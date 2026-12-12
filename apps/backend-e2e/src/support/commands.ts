/// <reference types="cypress" />

// Custom commands for backend API testing

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface Chainable<Subject> {
      /**
       * Make an API request without failing the test automatically on non-2xx responses.
       * @example cy.apiRequest('GET', '/health').then(res => { ... })
       */
      apiRequest(
        method: string,
        path: string,
        options?: Partial<Cypress.RequestOptions>
      ): Chainable<Cypress.Response<unknown>>;
    }
  }
}

/**
 * @function apiRequest - Wrapper around cy.request with consistent API test options
 * @param method - HTTP method
 * @param path - API path (relative to baseUrl)
 * @param options - Additional Cypress.request options
 * @example cy.apiRequest('GET', '/health')
 */
Cypress.Commands.add(
  'apiRequest',
  (method: string, path: string, options: Partial<Cypress.RequestOptions> = {}) => {
    return cy.request({
      method,
      url: path,
      failOnStatusCode: false,
      ...options,
    });
  }
);
