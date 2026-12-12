// Preserve grouping when the target accepts text but not native equations.
export function linearMathML(el: Element): string {
  if (el.localName === "annotation" || el.localName === "annotation-xml")
    return "";
  const a = Array.from(el.children, linearMathML);
  if (!a.length) return el.textContent || "";
  switch (el.localName) {
    case "mfrac":
      return "(" + a[0] + ")/(" + a[1] + ")";
    case "msqrt":
      return "√(" + a.join("") + ")";
    case "mroot":
      return "root(" + a[0] + ", " + a[1] + ")";
    case "msub":
      return a[0] + "₍" + a[1] + "₎";
    case "msup":
      return a[0] + "^(" + a[1] + ")";
    case "msubsup":
      return a[0] + "₍" + a[1] + "₎^(" + a[2] + ")";
    case "mtr":
      return a.join(", ");
    case "mtable":
      return "[" + a.join("; ") + "]";
    default:
      return a.join("");
  }
}
