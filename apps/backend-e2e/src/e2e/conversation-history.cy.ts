describe('Conversation History API authentication', () => {
  [
    '/api/conversation-history',
    '/api/conversation-history/migration-status',
    '/api/conversation-history/non-existent-id-xyz',
  ].forEach((endpoint) => {
    it(`GET ${endpoint}[401_unauthorized]: requires an authenticated session`, () => {
      cy.apiRequest('GET', endpoint).then((response) => {
        expect(response.status).to.eq(401);
        expect(response.body).to.have.property('success', false);
        expect(response.body).to.have.property('message', 'Authentication required');
      });
    });
  });
});
