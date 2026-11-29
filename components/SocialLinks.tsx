import { BRAND } from "@/lib/brand";

const ICON = {
  npm: <path fill="currentColor" d="M2 6h20v11h-10v1.6H7.6V17H2V6Zm1.6 9.4h2.6V9.2h1.6v6.2h1.4V7.6H3.6v7.8Zm6.6-7.8v9.4h2.8v-1.6h2.6V7.6h-5.4Zm2.8 1.6h1.4v4.6h-1.4V9.2Zm4.2-1.6v7.8h2.6V9.2h1.4v6.2h1.4V9.2h1.2v6.2h.8V7.6h-7.4Z" />,
  github: <path fill="currentColor" d="M12 1.8a10.2 10.2 0 0 0-3.2 19.9c.5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.2-3.5-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.4 1.1 3 .8.1-.7.4-1.1.7-1.4-2.3-.3-4.7-1.1-4.7-5 0-1.1.4-2 1.1-2.7-.1-.3-.5-1.3.1-2.7 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5.1 0c1.9-1.3 2.8-1 2.8-1 .6 1.4.2 2.4.1 2.7.7.7 1.1 1.6 1.1 2.7 0 3.9-2.4 4.7-4.7 5 .4.3.7 1 .7 1.9v2.8c0 .3.2.6.7.5A10.2 10.2 0 0 0 12 1.8Z" />,
  x: <path fill="currentColor" d="M17.8 2.5h3.3l-7.2 8.2 8.5 10.8h-6.6l-5.2-6.6-5.9 6.6H1.4l7.7-8.8L1 2.5h6.8l4.7 6.1 5.3-6.1Zm-1.2 17.1h1.8L6.6 4.3H4.6l12 15.3Z" />,
};

/** npm, GitHub and X, each with its mark and a label. */
export function SocialLinks({ className }: { className?: string }) {
  const items = [
    { href: BRAND.npm, label: "npm", icon: ICON.npm, size: 15 },
    { href: BRAND.github, label: "GitHub", icon: ICON.github, size: 15 },
    { href: BRAND.x, label: "@psykhe_rh", icon: ICON.x, size: 13, aria: "Psykhe on X" },
  ];
  return (
    <nav className={className} aria-label={`${BRAND.name} elsewhere`}>
      {items.map((it) => (
        <a key={it.label} href={it.href} target="_blank" rel="noopener noreferrer" aria-label={it.aria}>
          <svg width={it.size} height={it.size} viewBox="0 0 24 24" aria-hidden="true">{it.icon}</svg>
          <span>{it.label}</span>
        </a>
      ))}
    </nav>
  );
}
