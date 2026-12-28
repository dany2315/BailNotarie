/** Adresse saisie sur la page /pro, gardée en mémoire le temps d'ouvrir l'inscription : jamais dans l'adresse de la page. */
let waiting = "";
export const keepSignupEmail = (email: string) => { waiting = email; };
export function takeSignupEmail() {
  const email = waiting;
  waiting = "";
  return email;
}
