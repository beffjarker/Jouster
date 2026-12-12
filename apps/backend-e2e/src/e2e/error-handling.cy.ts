/**
 * Error handling and edge case tests.
 * Verifies the server returns well-formed error responses.
 */
describe('Error Handling', () => {
  describe('404 Not Found', () => {
    it('GET /unknown-route[404_not_found]: should return structured 404 for unknown root paths', () => {
      cy.apiRequest('GET', '/unknown-route-that-does-not-exist').then((response) => {
        expect(response.status).to.eq(404);
        expect(response.body).to.have.property('error', 'Not Found');
        expect(response.body).to.have.property('message').that.is.a('string');
        expect(response.body).to.have.property('path').that.is.a('string');
      });
    });

    it('GET /api/unknown-route[401_unauthorized]: should require authentication before resolving API routes', () => {
      cy.apiRequest('GET', '/api/unknown-endpoint').then((response) => {
        expect(response.status).to.eq(401);
        expect(response.body).to.have.property('success', false);
        expect(response.body).to.have.property('message', 'Authentication required');
      });
    });

  });

  describe('Protected API routes', () => {
    ['/api/emails', '/api/lastfm/recent-tracks'].forEach((endpoint) => {
      it(`GET ${endpoint}[401_unauthorized]: requires an authenticated session`, () => {
        cy.apiRequest('GET', endpoint).then((response) => {
          expect(response.status).to.eq(401);
          expect(response.body).to.have.property('success', false);
          expect(response.body).to.have.property('message', 'Authentication required');
        });
      });
    });
  });
});
