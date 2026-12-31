FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY StillGood.Shipping.Api.csproj .
RUN dotnet restore StillGood.Shipping.Api.csproj
COPY . .
RUN dotnet publish StillGood.Shipping.Api.csproj -c Release -o /app/publish --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://0.0.0.0:10000
EXPOSE 10000
ENTRYPOINT ["dotnet", "StillGood.Shipping.Api.dll"]
