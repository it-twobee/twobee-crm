import { ProgettiWorkspace } from '@/components/projects/pagine/ProgettiWorkspace'

export const revalidate = 0

export default function Page({ searchParams }: { searchParams: { client?: string; new?: string } }) {
  return <ProgettiWorkspace searchParams={searchParams} ambito="lavoro" />
}
