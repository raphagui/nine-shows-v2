import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { cookieName } from '@/server/access';

export default async function Page() {
  const cookie = (await cookies()).get(cookieName);
  redirect(cookie ? '/inicio' : '/login');
}
