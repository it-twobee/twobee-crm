import { SocialPagina } from '@/components/social/ped/SocialPagina'

export const dynamic = 'force-dynamic'

export default function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <SocialPagina base="/workspace" searchParams={searchParams} />
}
