import { PaginaCalendarioSolo } from '@/components/calendario/PaginaCalendarioSolo'

export const revalidate = 0

export default function CalendarioVendite() {
  return <PaginaCalendarioSolo base="/vendite" />
}
