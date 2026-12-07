import { redirect } from 'next/navigation'

/* §514 — progetti e task social stanno in una vista sola */
export default function Page() { redirect('/workspace/social?vista=attivita') }
