//+------------------------------------------------------------------+
//| «Brat-30min»: сетка каждые 30 минут (bratGrid.ts)                  |
//+------------------------------------------------------------------+
#ifndef BK_CORE_BRAT
#define BK_CORE_BRAT

#include "Common.mqh"

struct BgConfig
  {
   double stepMult;
   int    divisions;
   int    extension;
   int    recalcMin;
   double slMult;
   bool   tpNext;
   double minRr;
  };

void BgDefault(BgConfig &k)
  {
   k.stepMult = 1.0;
   k.divisions = 4;
   k.extension = 1;
   k.recalcMin = 30;
   k.slMult = 0.15;
   k.tpNext = false;
   k.minRr = 1.0;
  }

struct BgGrid
  {
   bool   ok;
   long   builtAt;
   double center;
   double step;
   double upper;
   double lower;
  };

int BgLevels(const BgConfig &cfg) { return cfg.divisions + 2 * cfg.extension + 1; }

//--- k-й уровень снизу
double BgLevel(const BgGrid &g, const BgConfig &cfg, const int k)
  {
   return g.lower + (k - cfg.extension) * (2.0 * g.step / cfg.divisions);
  }

//--- шаг сетки = ATR(14) часовых свечей, собранных из 15-минутных
double BgStep(const BkBar &m15[], const long at, const BgConfig &cfg)
  {
   BkBar h[];
   int n = 0;
   for(int i = 0; i < ArraySize(m15); i++)
     {
      if(m15[i].t + 900 > at) break;
      long bucket = m15[i].t - (m15[i].t % 3600);
      if(n > 0 && h[n - 1].t == bucket)
        {
         h[n - 1].h = MathMax(h[n - 1].h, m15[i].h);
         h[n - 1].l = MathMin(h[n - 1].l, m15[i].l);
         h[n - 1].c = m15[i].c;
         continue;
        }
      ArrayResize(h, n + 1, 256);
      h[n].t = bucket;
      h[n].o = m15[i].o;
      h[n].h = m15[i].h;
      h[n].l = m15[i].l;
      h[n].c = m15[i].c;
      n++;
     }
   if(n > 0 && h[n - 1].t + 3600 > at) n--;
   if(n < 15) return 0.0;
   return BkAtrN(h, n, 14) * cfg.stepMult;
  }

//--- перестроить сетку, когда пришло время или цена вышла за крайний уровень (m15 — только закрытые)
void BgUpdate(BgGrid &g, const BkBar &m15[], const double price, const long now, const BgConfig &cfg)
  {
   int n = ArraySize(m15);
   if(n == 0) return;
   long period = cfg.recalcMin * 60;
   long boundary = now - (now % period);
   bool due = !g.ok || g.builtAt < boundary || price < BgLevel(g, cfg, 0) || price > BgLevel(g, cfg, BgLevels(cfg) - 1);
   if(!due) return;
   long at = !g.ok || g.builtAt < boundary ? boundary : now;
   int anchor = n - 1;
   for(int i = n - 1; i >= 0; i--)
      if(m15[i].t + 900 <= at)
        {
         anchor = i;
         break;
        }
   double step = BgStep(m15, at, cfg);
   if(!(step > 0.0)) return;
   g.ok = true;
   g.builtAt = now;
   g.center = m15[anchor].c;
   g.step = step;
   g.upper = g.center + step;
   g.lower = g.center - step;
  }

//--- разворотная фигура на последней свече
bool BgPattern(const BkBar &a[], const int i, const int dir)
  {
   if(i < 1) return false;
   BkBar c = a[i];
   BkBar p = a[i - 1];
   double range = c.h - c.l;
   if(range <= 0.0) return false;
   double body = MathAbs(c.c - c.o);
   double lower = MathMin(c.o, c.c) - c.l;
   double upper = c.h - MathMax(c.o, c.c);
   bool mine = dir > 0 ? c.c > c.o : c.c < c.o;
   if(!mine) return false;
   double wick = dir > 0 ? lower : upper;
   double other = dir > 0 ? upper : lower;
   if(wick >= 2 * MathMax(body, range * 0.05) && other <= range * 0.25) return true;
   bool prevAgainst = dir > 0 ? p.c < p.o : p.c > p.o;
   bool engulf = dir > 0 ? (c.c >= p.o && c.o <= p.c) : (c.c <= p.o && c.o >= p.c);
   if(prevAgainst && engulf && body > MathAbs(p.c - p.o)) return true;
   if(i < 2) return false;
   BkBar pp = a[i - 2];
   bool ppAgainst = dir > 0 ? pp.c < pp.o : pp.c > pp.o;
   double pbody = MathAbs(p.c - p.o);
   bool mid = dir > 0 ? c.c > (pp.o + pp.c) / 2.0 : c.c < (pp.o + pp.c) / 2.0;
   return ppAgainst && pbody <= (p.h - p.l) * 0.3 && pbody < MathAbs(pp.c - pp.o) * 0.5 && mid;
  }

//--- вход по последней закрытой свече у уровня сетки; price — цена исполнения
void BgDetect(const BkBar &a[], const BgGrid &g, const double price, const BgConfig &cfg, BkSetup &out)
  {
   BkNoSetup(out);
   int i = ArraySize(a) - 1;
   if(i < 2 || !g.ok) return;
   BkBar c = a[i];
   for(int d = 0; d < 2; d++)
     {
      int dir = d == 0 ? 1 : -1;
      bool hit = false;
      double level = 0.0;
      for(int k = 0; k < BgLevels(cfg); k++)
        {
         double l = BgLevel(g, cfg, k);
         if(dir > 0)
           {
            if(l < g.center && c.l <= l && c.c > l && (!hit || l > level))
              {
               level = l;
               hit = true;
              }
           }
         else if(l > g.center && c.h >= l && c.c < l && (!hit || l < level))
           {
            level = l;
            hit = true;
           }
        }
      if(!hit || !BgPattern(a, i, dir)) continue;
      double outer = dir > 0 ? MathMin(g.lower, level) : MathMax(g.upper, level);
      double sl = outer - dir * g.step * cfg.slMult;
      double tp = g.center;
      if(cfg.tpNext)
        {
         bool has = false;
         double next = 0.0;
         for(int k = 0; k < BgLevels(cfg); k++)
           {
            double l = BgLevel(g, cfg, k);
            if(dir * (l - price) > 0.0 && (!has || dir * (l - next) < 0.0))
              {
               next = l;
               has = true;
              }
           }
         if(has) tp = next;
        }
      double risk = MathAbs(price - sl);
      double reward = dir * (tp - price);
      if(!(risk > 0.0) || !(reward > 0.0) || reward < cfg.minRr * risk) return;
      if(dir * (price - sl) <= 0.0) return;
      out.valid = true;
      out.dir = dir;
      out.sl = sl;
      out.tp = tp;
      out.signalTime = c.t;
      return;
     }
  }

#endif
