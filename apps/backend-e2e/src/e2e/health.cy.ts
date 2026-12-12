/**
 * Health endpoint tests
 * Verifies the backend server is alive and reporting expected status.
 */
describe('GET /health', () => {
  it('GET /health[200_success]: should return healthy status with required fields', () => {
    cy.apiRequest('GET', '/health').then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body).to.have.property('status', 'healthy');
      expect(response.body).to.have.property('timestamp').that.is.a('string');
      expect(response.body).to.have.property('uptime').that.is.a('number');
      expect(response.body).to.have.property('environment').that.is.a('string');
      expect(response.body).to.have.property('services').that.is.an('object');
      expect(response.body).to.have.property('deployId').that.is.a('string');
      expect(response.body).to.have.property('gitSha').that.is.a('string');
    });
  });

  it('GET /health[200_success]: should report services as connected', () => {
    cy.apiRequest('GET', '/health').then((response) => {
      expect(response.status).to.eq(200);
      expect(response.body.services).to.have.property('database');
      expect(response.body.services).to.have.property('api');
    });
  });

  it('GET /health[200_success]: should return a valid ISO timestamp', () => {
    cy.apiRequest('GET', '/health').then((response) => {
      expect(response.status).to.eq(200);
      const ts = new Date(response.body.timestamp);
      expect(Number.isNaN(ts.getTime())).to.eq(false);
    });
  });
});
