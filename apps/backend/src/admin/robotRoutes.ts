import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { deleteRobot, findRobot, isRobotStrategy, listRobots, saveRobot, setRobotEnabled } from '../db/robotRepository';
import { cleanRobotName, ROBOT_MAX_BYTES } from '../db/robotRules';

const route = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  handler(req, res).catch(next);
};

export function sendRobot(res: Response, robot: { fileName: string; data: Buffer }) {
  res.attachment(robot.fileName);
  res.type('application/octet-stream').send(Buffer.from(robot.data));
}

/** «Роботы»: the super admin attaches a robot file to a strategy and decides whether users may download it. */
export function createRobotAdminRouter(): Router {
  const router = Router();

  router.param('strategy', (_req, res, next, id: string) => {
    if (!isRobotStrategy(id)) return void res.status(404).json({ error: 'NOT_FOUND' });
    next();
  });

  router.get('/', route(async (_req, res) => {
    res.json({ robots: await listRobots() });
  }));

  // The file is the request body itself; its name comes in `?name=`.
  router.put(
    '/:strategy/file',
    express.raw({ type: 'application/octet-stream', limit: ROBOT_MAX_BYTES }),
    route(async (req, res) => {
      const name = cleanRobotName(req.query.name);
      if (!name) return void res.status(400).json({ error: 'ROBOT_TYPE' });
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) return void res.status(400).json({ error: 'ROBOT_EMPTY' });
      await saveRobot(String(req.params.strategy), name, req.body);
      res.json({ ok: true });
    }),
    (err: unknown, _req: Request, res: Response, next: NextFunction) => {
      if ((err as { type?: string }).type !== 'entity.too.large') return next(err);
      res.status(413).json({ error: 'ROBOT_TOO_LARGE' });
    },
  );

  router.get('/:strategy/file', route(async (req, res) => {
    const robot = await findRobot(String(req.params.strategy));
    if (!robot) return void res.status(404).json({ error: 'NOT_FOUND' });
    sendRobot(res, robot);
  }));

  router.patch('/:strategy', route(async (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') return void res.status(400).json({ error: 'INVALID_REQUEST' });
    if (!(await setRobotEnabled(String(req.params.strategy), req.body.enabled))) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  }));

  router.delete('/:strategy', route(async (req, res) => {
    if (!(await deleteRobot(String(req.params.strategy)))) return void res.status(404).json({ error: 'NOT_FOUND' });
    res.json({ ok: true });
  }));

  return router;
}
