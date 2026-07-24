type PortalLayoutProps = {
  children: React.ReactNode;
};

export function PortalLayout({ children }: PortalLayoutProps) {
  return (
    <div className="observer-portal-shell">
      <div className="observer-portal-content">{children}</div>
    </div>
  );
}
