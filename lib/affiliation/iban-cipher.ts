// Module serveur interne : l'IBAN complet n'est jamais écrit en clair, et il est effacé après le premier virement.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

function key() {
  const secret = process.env.AFFILIATION_IBAN_KEY || process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Clé de chiffrement des IBAN absente");
  return Buffer.from(hkdfSync("sha256", secret, "bailnotarie", "affiliation-iban", 32));
}

export function encryptIban(iban: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(iban, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
}

export function decryptIban(value: string) {
  const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
