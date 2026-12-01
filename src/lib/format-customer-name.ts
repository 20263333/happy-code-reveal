/**
 * Формат кардани ному насаби муштарӣ дар формати Title Case
 * Мисол: "ШОЙМАРДОНЗОДА РАҲМАТУЛЛО АВАЗХОН" -> "Шоймардонзода Раҳматулло Авазхон"
 * Ҳарфи аввали ҳар як қисми ном калон ва боқимондааш хурд мешавад.
 */
export function formatCustomerFullName(name: string | null | undefined): string {
  if (!name) return "";
  return String(name)
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (!part) return "";
      return part
        .split("-")
        .map((sub) => {
          if (!sub) return "";
          const first = sub.charAt(0).toUpperCase();
          const rest = sub.slice(1).toLowerCase();
          return first + rest;
        })
        .join("-");
    })
    .join(" ");
}
