import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { NgxNavigationalListService } from '@tmdjr/ngx-navigational-list';
import { ThemePickerService } from '@tmdjr/ngx-theme-picker';
import { NgxUserMetadataService } from '@tmdjr/ngx-user-metadata';
import type { UserMetadataDto } from '@tmdjr/user-metadata-contracts';
import { BehaviorSubject, of } from 'rxjs';
import { App } from './app';

describe('Structural navigation', () => {
  const profile = signal<UserMetadataDto | null>(null);
  const metadata$ = new BehaviorSubject<UserMetadataDto | null>(null);
  const metadata = {
    userMetadata: profile.asReadonly(),
    userMetadata$: metadata$.asObservable(),
    setAuthenticated: jasmine.createSpy('setAuthenticated'),
    invalidateUserMetadata: jasmine.createSpy('invalidateUserMetadata'),
  };
  const theme = signal('neon');
  const picker = {
    darkMode: signal(false),
    currentTheme: theme.asReadonly(),
    userSelectedTheme: theme,
  };
  const sampleProfile: UserMetadataDto = {
    _id: 'example-id',
    uuid: 'example-uuid',
    role: 'admin',
    __v: 0,
    firstName: 'Taylor',
    lastName: 'Lee',
  };
  const avatarEndpoint = '/api/auth/sign-in-methods';

  function setProfile(value: UserMetadataDto | null) {
    profile.set(value);
    metadata$.next(value);
  }
  const navigation = {
    setRoleState: jasmine.createSpy('setRoleState'),
    getFilteredNavigationBySubtypeAndState: jasmine
      .createSpy('filter')
      .and.callFake((_subtype: string, mode: string) =>
        of([
          {
            menuItemText: `${mode} home`,
            routeUrl: 'home',
            navSvgPath: '/assets/home.svg',
            headerSvgPath: '/assets/home.svg',
            children: [],
          },
          {
            menuItemText: `${mode} resources`,
            navSvgPath: 'devicon-angular-plain colored',
            headerSvgPath: 'devicon-angular-plain colored',
            children: [
              {
                menuItemText: `${mode} workshops`,
                routeUrl: 'workshops',
                navSvgPath: 'https://cdn.example.com/science.png',
                headerSvgPath: 'https://cdn.example.com/science.png',
                children: [],
              },
            ],
          },
        ])
      ),
  };
  beforeEach(async () => {
    setProfile(null);
    theme.set('neon');
    picker.darkMode.set(false);
    metadata.setAuthenticated.calls.reset();
    metadata.invalidateUserMetadata.calls.reset();
    navigation.setRoleState.calls.reset();
    navigation.getFilteredNavigationBySubtypeAndState.calls.reset();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideZonelessChangeDetection(),
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ThemePickerService, useValue: picker },
        { provide: NgxUserMetadataService, useValue: metadata },
        { provide: NgxNavigationalListService, useValue: navigation },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('hides disabled chrome, including the mobile toggle and all menu items', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    expect(navigation.getFilteredNavigationBySubtypeAndState).not.toHaveBeenCalled();
  });

  it('uses mode-specific data and resets disclosure on mode/role changes', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentRef.setInput('role', 'admin');
    for (const mode of ['full', 'relaxed', 'compact']) {
      fixture.componentRef.setInput('mode', mode);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('nav').dataset.mode).toBe(mode);
      const brand = fixture.nativeElement.querySelector('a.brand') as HTMLAnchorElement;
      expect(brand.getAttribute('href')).toBe('/');
      expect(brand.getAttribute('aria-label')).toBe('Ngx Workshop home');
      expect(brand.textContent?.trim()).toBe('Ngx Workshop');
      expect(brand.querySelector<HTMLElement>('.brand-mark')?.style.maskImage).toContain(
        'url('
      );
      expect(fixture.nativeElement.textContent).toContain(`${mode.toUpperCase()} home`);
      expect(fixture.nativeElement.textContent).not.toContain(
        `${mode === 'compact' ? 'FULL' : 'COMPACT'} home`
      );
      const toggle = fixture.nativeElement.querySelector('.mobile-toggle') as HTMLButtonElement;
      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      fixture.nativeElement
        .querySelector('nav')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      fixture.componentInstance.mobileOpen.set(true);
    }
    fixture.componentRef.setInput('role', 'publisher');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.mobileOpen()).toBeFalse();
    expect(navigation.setRoleState).toHaveBeenCalledWith('publisher');
    fixture.componentRef.setInput('mode', 'disabled');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
  });

  it('marks a menu active only on its child route or a nested page', async () => {
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: '**', children: [] }]);
    const fixture = TestBed.createComponent(App);
    fixture.componentRef.setInput('role', 'admin');
    fixture.componentRef.setInput('mode', 'full');
    fixture.detectChanges();
    const active = () => fixture.nativeElement.querySelector('button.nav-item.is-active');
    await router.navigateByUrl('/workshops/angular?filter=all');
    fixture.detectChanges();
    expect(active()).not.toBeNull();
    await router.navigateByUrl('/workshops-other');
    fixture.detectChanges();
    expect(active()).toBeNull();
  });

  it('uses a native button and Material menu for children; mode changes close the overlay', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentRef.setInput('role', 'admin');
    fixture.componentRef.setInput('mode', 'full');
    fixture.detectChanges();
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('button.nav-item') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.querySelector('i.devicon-angular-plain')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a.nav-item img')?.getAttribute('src')).toBe(
      '/assets/home.svg'
    );
    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('[role="menu"]')?.textContent).toContain('FULL workshops');
    expect(document.querySelector('[role="menu"] img')?.getAttribute('src')).toBe(
      'https://cdn.example.com/science.png'
    );
    fixture.componentRef.setInput('mode', 'compact');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the five account commands and uses the registered Settings route', async () => {
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'settings', redirectTo: 'home' }]);
    const fixture = TestBed.createComponent(App);
    fixture.componentRef.setInput('mode', 'full');
    fixture.componentRef.setInput('role', 'admin');
    fixture.detectChanges();
    await fixture.whenStable();

    const header: HTMLElement = fixture.nativeElement;
    const trigger = header.querySelector<HTMLButtonElement>('[aria-label="Account menu"]')!;
    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const panel = document.querySelector('[role="menu"]')!;
    const items = Array.from(panel.querySelectorAll<HTMLElement>('button, a'));
    const labels = items.map((item) =>
      item.textContent!.replace(item.querySelector('mat-icon')?.textContent ?? '', '').trim()
    );
    expect(labels).toEqual(['Dark Mode', 'Workshop', 'Amber', 'Settings', 'Sign Out']);
    expect(items[3].getAttribute('href')).toBe('/settings');

    items[2].click();
    fixture.detectChanges();
    expect(theme()).toBe('amber');
  });

  it('uses the shared profile photo and falls back through the linked providers to initials', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.componentRef.setInput('mode', 'full');
    fixture.componentRef.setInput('role', 'admin');
    const custom = 'https://example.invalid/custom.png';
    const google = 'https://example.invalid/google.png';
    const github = 'https://example.invalid/github.png';
    setProfile({ ...sampleProfile, avatarUrl: custom });
    const http = TestBed.inject(HttpTestingController);
    http.expectOne({ method: 'GET', url: avatarEndpoint }).flush({
      providers: [
        { provider: 'github', avatarUrl: github },
        { provider: 'google', avatarUrl: google },
      ],
    });
    fixture.detectChanges();
    const header: HTMLElement = fixture.nativeElement;
    const image = () => header.querySelector<HTMLImageElement>('.account-avatar img');
    expect(image()?.getAttribute('src')).toBe(custom);
    image()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(image()?.getAttribute('src')).toBe(google);
    image()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(image()?.getAttribute('src')).toBe(github);
    image()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(header.querySelector('.account-avatar')?.textContent?.trim()).toBe('TL');
  });

  it('shows sign-out failure and clears cached authentication after a successful retry', async () => {
    const fixture = TestBed.createComponent(App);
    const redirect = spyOn(fixture.componentInstance, 'redirectToLogin');
    fixture.componentRef.setInput('mode', 'full');
    fixture.componentRef.setInput('role', 'publisher');
    fixture.detectChanges();
    await fixture.whenStable();
    const header: HTMLElement = fixture.nativeElement;
    const trigger = header.querySelector<HTMLButtonElement>('[aria-label="Account menu"]')!;
    const clickSignOut = async () => {
      trigger.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const menu = document.querySelector('[role="menu"]')!;
      expect(menu.querySelector('a')?.href).toBe('https://admin.ngx-workshop.io/settings');
      Array.from(menu.querySelectorAll('button'))
        .find((button) => button.textContent?.includes('Sign Out'))!
        .click();
    };

    const http = TestBed.inject(HttpTestingController);
    await clickSignOut();
    http.expectOne({ method: 'GET', url: '/api/auth/sign-out' }).flush(null, {
      status: 503,
      statusText: 'Unavailable',
    });
    fixture.detectChanges();
    expect(header.querySelector('[role="alert"]')?.textContent).toContain('Try again');
    expect(redirect).not.toHaveBeenCalled();

    await clickSignOut();
    http.expectOne('/api/auth/sign-out').flush(null);
    expect(metadata.setAuthenticated).toHaveBeenCalledWith(false);
    expect(metadata.invalidateUserMetadata).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('offers the Workshop host palette when the learner shell supplies it', () => {
    const previous = ThemePickerService.THEMES;
    try {
      ThemePickerService.THEMES = ['academy', 'rewind'].map((name) => ({
        name,
        displayName: name,
        color: '#000',
        lightTheme: name + '-light',
        darkTheme: name + '-dark',
      }));
      const fixture = TestBed.createComponent(App);
      expect(fixture.componentInstance.themes.map((theme) => theme.name)).toEqual([
        'academy',
        'rewind',
      ]);
    } finally {
      ThemePickerService.THEMES = previous;
    }
  });
});
