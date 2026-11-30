import { ProgettiAdmin } from '@/components/projects/pagine/ProgettiAdmin'
import { BarraSocial } from '@/components/social/ped/BarraSocial'

export const revalidate = 0

export default function Page({ searchParams }: { searchParams: { client?: string; new?: string } }) {
  return (
    <>
      <BarraSocial base="" attiva="progetti" />
      <ProgettiAdmin searchParams={searchParams} ambito="social" />
    </>
  )
}
