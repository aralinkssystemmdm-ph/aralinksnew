
export function toTitleCase(text: string) {
  return text.replace(/\w\S*/g, (word) =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  );
}

export function cleanPONumber(poString: string | null | undefined): string {
  if (!poString) return '';
  if (!poString.includes('{')) return poString;
  
  return poString.split(';')
    .map(part => {
      const match = part.match(/(.*)\s\{(.*)\}/);
      return match ? match[1].trim() : part.trim();
    })
    .join(', ');
}
