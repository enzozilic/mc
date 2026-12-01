import { redirect } from 'next/navigation';
import { getPageContext } from '@/lib/context';
import { homeForRole } from '@/lib/nav';

export default async function Home() {
  const ctx = await getPageContext();
  redirect(homeForRole(ctx.membership.role));
}
