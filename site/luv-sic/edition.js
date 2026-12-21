// Both editions share section IDs. Keep the reader in the same passage.
const other = document.querySelector('.editions a');
const passages = [...document.querySelectorAll('.reading section')];
const edition = other.href;
function syncEdition() {
  const anchor = passages.filter(section => section.getBoundingClientRect().top <= innerHeight * .35).pop();
  const href = anchor ? edition + '#' + anchor.id : edition;
  if (other.href !== href) other.href = href;
}
addEventListener('scroll', syncEdition, { passive: true });
addEventListener('pageshow', syncEdition);
