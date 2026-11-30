import { ProgettiAdmin } from '@/components/projects/pagine/ProgettiAdmin'

export const revalidate = 0

export default function Page({ searchParams }: { searchParams: { client?: string; new?: string } }) {
  return <ProgettiAdmin searchParams={searchParams} ambito="lavoro" />
}
