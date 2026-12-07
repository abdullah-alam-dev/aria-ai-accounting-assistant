import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';
dotenv.config();

// One connection pool for the app. server.js checks the connection at startup.
const sequelize = new Sequelize(process.env.PG_URL, {
  dialect: 'postgres',
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  pool: { max: 5, min: 0, acquire: 30000, idle: 10000 },
  dialectOptions: { ssl: false }
});

export default sequelize;
