FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY backend/api-v2/StillGood.Api.V2.csproj backend/api-v2/
COPY backend/shared/ backend/shared/
RUN dotnet restore backend/api-v2/StillGood.Api.V2.csproj
COPY backend/api-v2/ backend/api-v2/
RUN dotnet publish backend/api-v2/StillGood.Api.V2.csproj -c Release --no-restore -o /app/publish /p:UseAppHost=false \
    && cp backend/api-v2/appsettings.example.json /app/publish/appsettings.json

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
ARG BUILD_COMMIT=local
WORKDIR /app
ENV ASPNETCORE_ENVIRONMENT=Production \
    BUILD_COMMIT=${BUILD_COMMIT} \
    ASPNETCORE_HTTP_PORTS=8080 \
    BackgroundWorkers__Enabled=false \
    ShippingSimulation__AllowProofBypass=false
EXPOSE 8080
COPY --from=build /app/publish/ ./
USER app
ENTRYPOINT ["dotnet", "StillGood.Api.V2.dll"]
