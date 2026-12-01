import { type ReactElement, type ReactNode } from 'react';
import { GbfsAuthProvider } from '../../context/GbfsAuthProvider';

/**
 * Shared by the report (/gbfs-validator) and its expanded map
 * (/gbfs-validator/map), so a feed's credentials survive moving between them.
 */
export default function GbfsValidatorLayout({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return <GbfsAuthProvider>{children}</GbfsAuthProvider>;
}
