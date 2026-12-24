import { Service, inject, signal, computed } from '@angular/core';
import {
  type ActivatedRouteSnapshot,
  NavigationEnd,
  Router,
} from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';

export interface BreadcrumbItem {
  readonly label: string;
  readonly url: string;
  readonly icon?: string;
}

@Service()
export class BreadcrumbState {
  readonly #router = inject(Router);
  readonly #transloco = inject(TranslocoService);

  readonly #dynamicLabel = signal<string | null>(null);

  readonly #routeBreadcrumbs = toSignal(
    this.#router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.#buildBreadcrumbs()),
    ),
    { initialValue: [] },
  );

  readonly breadcrumbs = computed(() => {
    const items = this.#routeBreadcrumbs();
    const dynamicLabel = this.#dynamicLabel();

    if (!dynamicLabel || items.length === 0) {
      return items;
    }

    const lastIndex = items.length - 1;
    return items.map((item, index) =>
      index === lastIndex ? { ...item, label: dynamicLabel } : item,
    );
  });

  setDynamicBreadcrumb(label: string): void {
    this.#dynamicLabel.set(label);
  }

  clearDynamicBreadcrumb(): void {
    this.#dynamicLabel.set(null);
  }

  #buildBreadcrumbs(): BreadcrumbItem[] {
    const path: string[] = [];
    const items: BreadcrumbItem[] = [];
    let route: ActivatedRouteSnapshot | null =
      this.#router.routerState.snapshot.root;

    for (; route; route = route.firstChild) {
      path.push(...route.url.map((segment) => segment.path));
      const label: string | undefined = route.data['breadcrumb'];
      // An empty child route inherits its parent's data: it would repeat the crumb.
      if (!label || route.routeConfig?.path === '') continue;

      const url = this.#router.serializeUrl(this.#router.createUrlTree(path));
      items.push({
        label: this.#transloco.translate(label),
        icon: route.data['icon'],
        url: url || '/',
      });
    }

    return items;
  }
}
