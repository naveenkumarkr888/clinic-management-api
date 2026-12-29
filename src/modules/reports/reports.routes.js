import { Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { notFound } from '../../errors.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { receiveFile } from '../../middleware/upload.js';
import { idParam, validate } from '../../middleware/validate.js';
import { addReport, deleteReport, getReportFile, listReports } from './reports.service.js';

const params = z.object({ reportId: idParam });
const body = z.object({ title: z.string().trim().min(1, 'is required').max(150) });

export const reportRoutes = Router();

reportRoutes.use(authenticate);

reportRoutes.post('/', requireRole('PATIENT'), receiveFile, validate({ body }), async (req, res) => {
  res.status(201).json({ data: await addReport(req.user.id, req.valid.body.title, req.file) });
});

reportRoutes.get('/', requireRole('PATIENT'), async (req, res) => {
  res.json({ data: await listReports(req.user.id) });
});

reportRoutes.get('/:reportId/download', validate({ params }), async (req, res, next) => {
  const { storedName, fileName } = await getReportFile(req.user, req.valid.params.reportId);
  res.download(storedName, fileName, { root: config.uploadDir }, (error) => {
    if (!error) return;
    // Express puts the full path on the server in this message, so it is replaced.
    next(error.status === 404 ? notFound('The file for this report is missing') : error);
  });
});

reportRoutes.delete('/:reportId', requireRole('PATIENT'), validate({ params }), async (req, res) => {
  await deleteReport(req.user.id, req.valid.params.reportId);
  res.status(204).end();
});
