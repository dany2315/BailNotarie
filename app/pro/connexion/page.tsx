import { redirect } from "next/navigation";

/** Une seule page de connexion pour tout le site. */
export default function Page() { redirect("/client/login"); }
