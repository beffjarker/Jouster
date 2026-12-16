import { PAGE_REGISTRY, isPrivatePath } from './page-registry';

describe('page-registry', () => {
  it('keeps the personal pages private', () => {
    const privatePaths = PAGE_REGISTRY.filter((page) => page.requiresAuth).map((page) => page.path);

    expect(privatePaths).toEqual(
      expect.arrayContaining(['/emails', '/music', '/highlights', '/conversation-history']),
    );
  });

  it('never marks a page both public and auth-required', () => {
    PAGE_REGISTRY.forEach((page) => {
      expect(page.isPublic && page.requiresAuth).toBe(false);
    });
  });

  describe('isPrivatePath', () => {
    it.each([
      '/emails', '/emails/2020', '/emails?x=1', '/emails#top', '/conversation-history',
      '/emails;folder=inbox', '/emails;folder=inbox/detail', '/emails;folder=inbox?page=2',
    ])(
      'treats %s as private',
      (url) => expect(isPrivatePath(url)).toBe(true),
    );

    it.each(['/', '/about', '/interactive-playground', '/old-flash-experiments', '/jouster-quest', '/emailsx', '/contact?from=emails', '/about;ref=emails'])(
      'treats %s as public',
      (url) => expect(isPrivatePath(url)).toBe(false),
    );
  });
});
