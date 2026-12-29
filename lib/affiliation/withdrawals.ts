// Module serveur interne : demande de retrait d'un professionnel.
import { AffiliateCommissionStatus as CS, AffiliateStatus, AffiliateWithdrawalStatus as WS, NotificationType, type Affiliate } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notifyTeamSafely } from "@/lib/notifications/notify";
import { deleteFileFromS3, generateS3FileKey, uploadFileToS3 } from "@/lib/utils/s3-client";
import { euroText } from "./format";
import { encryptIban } from "./iban-cipher";
import { MAX_FILES_BYTES, MIN_WITHDRAWAL, cleanIban, isValidIban } from "./types";

export const withdrawalKey = (id: string) => `AFF_WITHDRAWAL:${id}`;
export class WithdrawalError extends Error {}

async function readPdf(value: FormDataEntryValue | null, missing: string) {
  if (!(value instanceof File) || value.size === 0) throw new WithdrawalError(missing);
  const body = Buffer.from(await value.arrayBuffer());
  if (body.subarray(0, 1024).indexOf("%PDF-") < 0) throw new WithdrawalError(`« ${value.name} » n'est pas un PDF.`);
  return { body, name: value.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-120) || "document.pdf" };
}

const keep = async (file: { body: Buffer; name: string }) => (await uploadFileToS3(file.body, generateS3FileKey(file.name), "application/pdf")).fileKey;
export async function eraseFile(key: string | null | undefined) {
  if (!key) return true;
  try {
    await deleteFileFromS3(key);
    return true;
  } catch (error) {
    console.error("[affiliation] fichier non effacé", key, error);
    return false;
  }
}

export async function requestWithdrawal(pro: Affiliate, form: FormData) {
  if (pro.status === AffiliateStatus.REVIEW) throw new WithdrawalError("Nous vérifions encore votre société. Les retraits s'ouvrent ensuite.");
  if (pro.status !== AffiliateStatus.ACTIVE) throw new WithdrawalError("Votre compte est suspendu. Écrivez-nous pour en parler.");
  // Un retrait à la fois : le RIB et l'IBAN d'une 2e demande ne seraient pas effacés avec ceux de la première.
  if (await prisma.affiliateWithdrawal.count({ where: { affiliateId: pro.id, status: WS.REQUESTED } })) throw new WithdrawalError("Un retrait est déjà en cours. Vous pourrez en demander un autre dès qu'il sera versé.");
  const available = await prisma.affiliateCommission.aggregate({ where: { affiliateId: pro.id, status: CS.AVAILABLE }, _sum: { amount: true } });
  const balance = available._sum.amount ?? 0;
  if (balance < MIN_WITHDRAWAL * 100) throw new WithdrawalError(`Le retrait est possible dès ${MIN_WITHDRAWAL} €.`);
  // Montant de la facture : si le solde a bougé depuis l'ouverture de la page, elle ne correspond plus.
  if (Number(form.get("amount")) !== balance / 100) throw new WithdrawalError(`Votre solde vient de changer : il est de ${euroText(balance)}. Rechargez la page et vérifiez le montant de votre facture.`);

  const invoice = await readPdf(form.get("invoice"), "Ajoutez votre facture.");
  const first = !pro.beneficiarySince;
  const iban = first ? cleanIban(String(form.get("iban") ?? "")) : "";
  if (first && !isValidIban(iban)) throw new WithdrawalError("Cet IBAN n'est pas correct. Vérifiez-le.");
  const rib = first ? await readPdf(form.get("rib"), "Ajoutez votre RIB.") : null;
  if (invoice.body.length + (rib?.body.length ?? 0) > MAX_FILES_BYTES) throw new WithdrawalError("Vos fichiers sont trop lourds : 4 Mo au maximum en tout.");

  const invoiceKey = await keep(invoice);
  let ribKey: string | null = null;
  try {
    if (rib) ribKey = await keep(rib);
    const withdrawal = await prisma.$transaction(async (tx) => {
      const created = await tx.affiliateWithdrawal.create({
        data: {
          affiliateId: pro.id,
          amount: balance,
          invoiceKey,
          invoiceName: invoice.name,
          ribKey,
          ribName: rib?.name ?? null,
          ibanCipher: first ? encryptIban(iban) : null,
          ibanLast4: first ? iban.slice(-4) : pro.ibanLast4 ?? "",
        },
      });
      // Double clic, bail annulé ou compte suspendu entre-temps : le montant ne tombe plus juste, rien n'est enregistré.
      await tx.affiliateCommission.updateMany({ where: { affiliateId: pro.id, status: CS.AVAILABLE }, data: { status: CS.REQUESTED, withdrawalId: created.id } });
      const taken = await tx.affiliateCommission.aggregate({ where: { withdrawalId: created.id }, _sum: { amount: true } });
      const fresh = await tx.affiliate.findUniqueOrThrow({ where: { id: pro.id }, select: { status: true } });
      if ((taken._sum.amount ?? 0) !== balance || fresh.status !== AffiliateStatus.ACTIVE) throw new WithdrawalError("Votre solde vient de changer. Rechargez la page avant de recommencer.");
      return created;
    });
    await notifyTeamSafely({
      type: NotificationType.AFFILIATE_WITHDRAWAL_REQUESTED,
      targetType: "AFFILIATE",
      targetId: pro.id,
      eventKey: withdrawalKey(withdrawal.id),
      dedupe: true,
      metadata: { company: pro.company, amount: euroText(balance) },
    });
    return withdrawal;
  } catch (error) {
    await Promise.all([eraseFile(invoiceKey), eraseFile(ribKey)]);
    throw error;
  }
}

