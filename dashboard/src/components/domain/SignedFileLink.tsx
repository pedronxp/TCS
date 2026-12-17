import { forwardRef, type AnchorHTMLAttributes } from 'react';
import { openFileTab, showSignedFile } from '@/lib/openSignedFile';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'> & { href: string };

/** Link para arquivo com acesso temporário: a nova aba mostra o endereço do TCS. */
export const SignedFileLink = forwardRef<HTMLAnchorElement, Props>(({ href, onClick, ...props }, ref) => (
  <a
    ref={ref}
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    {...props}
    onClick={(event) => {
      onClick?.(event);
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const tab = openFileTab();
      if (!tab) return;
      event.preventDefault();
      void showSignedFile(tab, href);
    }}
  />
));
SignedFileLink.displayName = 'SignedFileLink';
