IF OBJECT_ID(N'dbo.AuthSession', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AuthSession (
        Id uniqueidentifier NOT NULL PRIMARY KEY,
        UserId int NOT NULL,
        Role nvarchar(20) NOT NULL,
        Username nvarchar(200) NOT NULL,
        FullName nvarchar(500) NOT NULL,
        Email nvarchar(500) NULL,
        TokenHash nvarchar(64) NOT NULL,
        TokenEnvelope nvarchar(2000) NOT NULL,
        PreviousHash nvarchar(64) NULL,
        PreviousUntil datetime2 NULL,
        AuthenticatedAt datetime2 NOT NULL,
        LastUsedAt datetime2 NOT NULL,
        ExpiresAt datetime2 NOT NULL,
        RememberMe bit NOT NULL,
        Revoked bit NOT NULL
    );
    CREATE UNIQUE INDEX IX_AuthSession_TokenHash ON dbo.AuthSession(TokenHash);
END;
IF COL_LENGTH(N'dbo.AuthSession', N'TokenEnvelope') IS NULL
    ALTER TABLE dbo.AuthSession ADD TokenEnvelope nvarchar(2000) NOT NULL CONSTRAINT DF_AuthSession_Envelope DEFAULT '';
