// Helper para formatar data sem problema de timezone
// Evita o bug onde "2026-11-15" vira "14/11/2026" por causa de UTC
export const formatDateBR = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '-'
  const [datePart] = dateStr.split('T')
  const [year, month, day] = datePart.split('-')
  return `${day}/${month}/${year}`
}
