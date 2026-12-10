/**
 * Copie du texte dans le presse-papiers
 * @param text - Le texte à copier
 * @returns Promise<boolean> - true si la copie a réussi, false sinon
 */
export async function copyToClipboard(text: string): Promise<boolean> {
    try {
      if (!text) {
        return false;
      }
  
      // Vérifier si l'API Clipboard est disponible
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
  
      // Fallback pour les navigateurs plus anciens
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
  
      try {
        const successful = document.execCommand("copy");
        document.body.removeChild(textArea);
        return successful;
      } catch (err) {
        document.body.removeChild(textArea);
        return false;
      }
    } catch (error) {
      console.error("Erreur lors de la copie dans le presse-papiers:", error);
      return false;
    }
  }
  
/**
 * Copie mise en forme (HTML) avec le texte brut en secours : collé dans Word, le texte garde sa mise en page.
 * Sans l'API ClipboardItem, copie le texte brut.
 */
export async function copyRich(html: string, text: string): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      return true;
    }
  } catch (error) {
    console.error("Copie mise en forme impossible, copie du texte brut:", error);
  }
  return copyToClipboard(text);
}
