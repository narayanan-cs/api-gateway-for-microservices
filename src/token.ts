import jwt from 'jsonwebtoken';
import config from './config';

const payload = {
  sub: 'user123',
  name: 'Alice',
  role: 'admin'
};

const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });

console.log(token);
