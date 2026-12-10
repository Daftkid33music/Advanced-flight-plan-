/** Print one section (data-section) or the whole document. */
export function printSection(section?: "table" | "timeline") {
  if (section) document.body.dataset.printOnly = section;
  const clear = () => { delete document.body.dataset.printOnly; window.removeEventListener("afterprint", clear); };
  window.addEventListener("afterprint", clear);
  window.print();
  setTimeout(clear, 1500);
}
