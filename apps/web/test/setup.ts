// Set outright: a parallel worker loads the local .env, whose API_URL would win over a default.
process.env.API_URL = 'http://api.test';
