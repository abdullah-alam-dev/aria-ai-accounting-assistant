import express from 'express';
import { authenticate } from '../middlewares/authMiddlewares.js';
import {
  chat,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  getStatus,
  listConversations,
  renameConversation,
} from '../controllers/ariaController.js';

const ariaRouter = express.Router();

ariaRouter.get('/status', authenticate, getStatus);
ariaRouter.post('/chat', authenticate, chat);
ariaRouter.get('/conversations', authenticate, listConversations);
ariaRouter.delete('/conversations', authenticate, deleteAllConversations);
ariaRouter.get('/conversations/:id', authenticate, getConversation);
ariaRouter.patch('/conversations/:id', authenticate, renameConversation);
ariaRouter.delete('/conversations/:id', authenticate, deleteConversation);

export default ariaRouter;
