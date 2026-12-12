describe('API authentication gate', () => {
  it('GET /api/auth/verify[200_unauthenticated]: reports an unauthenticated session', () => {
    cy.apiRequest('GET', '/api/auth/verify').then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.have.property('success', true);
      expect(response.body).to.have.property('authenticated', false);
    });
  });

  it('POST /api/auth/login[400_missing_password]: rejects a login without a password', () => {
    cy.apiRequest('POST', '/api/auth/login', {
      headers: { ['X-Requested-With']: 'XMLHttpRequest' },
      body: {},
    }).then((response) => {
      expect(response.status).to.eq(400);
      expect(response.body).to.have.property('success', false);
      expect(response.body).to.have.property('message', 'Password is required');
    });
  });

  it('POST /api/auth/login[403_missing_xhr_header]: rejects state changes without the required header', () => {
    cy.apiRequest('POST', '/api/auth/login', {
      body: { password: 'not-a-real-password' },
    }).then((response) => {
      expect(response.status).to.eq(403);
      expect(response.body).to.have.property('message', 'Missing required header');
    });
  });
});
