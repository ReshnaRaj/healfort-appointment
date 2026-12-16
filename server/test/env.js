process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'mysql://clinic:clinic_dev_pw@127.0.0.1:3317/healforthospital_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-0000';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-000';
process.env.CORS_ORIGINS = 'http://localhost:9003';
process.env.RATE_LIMIT_PER_MIN = '100000';
