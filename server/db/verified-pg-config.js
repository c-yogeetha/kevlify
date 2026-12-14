function getVerifiedPgConfig(connectionString) {
    if (typeof connectionString !== 'string' || !connectionString.trim()) {
        throw new Error('A PostgreSQL connection string is required.');
    }

    const databaseUrl = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
        throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
    }

    // Remove pg-connection-string's sslmode parsing so its empty SSL object
    // cannot override the explicit Node TLS verification settings below.
    // PostgreSQL traffic remains encrypted and certificate/hostname checked.
    databaseUrl.searchParams.delete('sslmode');

    return {
        connectionString: databaseUrl.toString(),
        ssl: { rejectUnauthorized: true },
        connectionTimeoutMillis: 10_000,
        keepAlive: true,
    };
}

module.exports = { getVerifiedPgConfig };
