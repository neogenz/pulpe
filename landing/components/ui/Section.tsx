import type { HTMLAttributes, ReactNode } from "react";
import { Container } from "./Container";

interface SectionProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
}

export function Section({ children, className = "", ...props }: SectionProps) {
  return (
    <section
      className={`scroll-mt-24 py-10 lg:scroll-mt-28 lg:py-15 bg-transparent ${className}`}
      {...props}
    >
      <Container className="relative z-10">{children}</Container>
    </section>
  );
}
