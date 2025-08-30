@echo off
echo Starting Blog API with RBAC...
echo.
echo Make sure MongoDB is running on localhost:27017
echo.
echo Installing dependencies...
npm install
echo.
echo Starting the application...
npm run dev
pause
