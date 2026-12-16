import { redirect } from 'next/navigation';

/** The verification screen moved into the Drive app. Old links and bookmarks still arrive. */
export default function OldVerifyPage(): never {
  redirect('/drive/verify');
}
