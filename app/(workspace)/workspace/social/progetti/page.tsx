import { ProgettiWorkspace } from '@/components/projects/pagine/ProgettiWorkspace'
import { BarraSocial } from '@/components/social/ped/BarraSocial'

export const revalidate = 0

export default function Page({ searchParams }: { searchParams: { client?: string; new?: string } }) {
  return (
    <>
      <BarraSocial base="/workspace" attiva="progetti" />
      <ProgettiWorkspace searchParams={searchParams} ambito="social" />
    </>
  )
}
