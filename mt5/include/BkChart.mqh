//+------------------------------------------------------------------+
//| BkChart.mqh — сделки робота на графике: свечи сигнала, вход,      |
//| стоп, цель и выход. Берётся из позиций и истории счёта, поэтому   |
//| работает у всех роботов и восстанавливается после перезапуска.    |
//+------------------------------------------------------------------+
#ifndef BK_CHART_MQH
#define BK_CHART_MQH

#include "BkTrade.mqh"

#define BK_TR "BKTR_"

int      g_bkSeenDeals = -1;
datetime g_bkHistoryAt = 0;

//--- на светлом графике нужны светлые заливки, на тёмном — тёмные
bool BkLightChart()
  {
   long bg = ChartGetInteger(0, CHART_COLOR_BACKGROUND);
   return (bg & 0xFF) + ((bg >> 8) & 0xFF) + ((bg >> 16) & 0xFF) > 384;
  }

void BkObjLook(const string n, const color clr, const string tip)
  {
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, n, OBJPROP_TOOLTIP, tip);
  }

void BkArea(const string n, const datetime t1, const double p1, const datetime t2, const double p2, const color clr, const bool fill, const string tip)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_RECTANGLE, 0, t1, p1, t2, p2);
   ObjectMove(0, n, 0, t1, p1);
   ObjectMove(0, n, 1, t2, p2);
   BkObjLook(n, clr, tip);
   ObjectSetInteger(0, n, OBJPROP_FILL, fill);
   ObjectSetInteger(0, n, OBJPROP_BACK, fill);
   ObjectSetInteger(0, n, OBJPROP_WIDTH, fill ? 1 : 2);
  }

void BkSegment(const string n, const datetime t1, const double p1, const datetime t2, const double p2, const color clr,
               const ENUM_LINE_STYLE style, const int width, const string tip)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_TREND, 0, t1, p1, t2, p2);
   ObjectMove(0, n, 0, t1, p1);
   ObjectMove(0, n, 1, t2, p2);
   BkObjLook(n, clr, tip);
   ObjectSetInteger(0, n, OBJPROP_RAY_RIGHT, false);
   ObjectSetInteger(0, n, OBJPROP_STYLE, style);
   ObjectSetInteger(0, n, OBJPROP_WIDTH, width);
  }

void BkNote(const string n, const datetime t, const double price, const string text, const color clr, const ENUM_ANCHOR_POINT anchor)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_TEXT, 0, t, price);
   ObjectMove(0, n, 0, t, price);
   BkObjLook(n, clr, text);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_FONT, "Segoe UI");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 9);
   ObjectSetInteger(0, n, OBJPROP_ANCHOR, anchor);
  }

void BkMark(const string n, const ENUM_OBJECT type, const datetime t, const double price, const color clr, const string tip)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, type, 0, t, price);
   ObjectMove(0, n, 0, t, price);
   BkObjLook(n, clr, tip);
   ObjectSetInteger(0, n, OBJPROP_WIDTH, 2);
  }

//--- свечи, по которым робот принял решение: рамка от свечи сигнала до входа
void BkSignalFrame(const string p, const long id, const datetime entryTime)
  {
   if(!GlobalVariableCheck(BkPosKey(id, "t"))) return;
   long sinceUtc = (long)GlobalVariableGet(BkPosKey(id, "t"));
   if(sinceUtc <= 0) return;
   datetime from = (datetime)(sinceUtc + g_bkOffset);
   if(from >= entryTime || entryTime - from > 2 * 86400) return;
   datetime to = (datetime)(entryTime - entryTime % 300 - 1);   // без свечи, на которой уже вошли
   if(to < from) to = from;
   MqlRates r[];
   int got = CopyRates(_Symbol, PERIOD_M5, from, to, r);
   if(got <= 0) return;
   double hi = r[0].high, lo = r[0].low;
   for(int i = 1; i < got; i++)
     {
      hi = MathMax(hi, r[i].high);
      lo = MathMin(lo, r[i].low);
     }
   color gold = BkLightChart() ? C'176,120,0' : C'255,200,60';
   BkArea(p + "sig", from, hi, entryTime, lo, gold, false, "Свечи, давшие сигнал");
   BkNote(p + "sigText", from, hi, "Сигнал", gold, ANCHOR_LEFT_LOWER);
  }

//--- одна сделка; t1 = 0 — ещё открыта. stop — стоп при входе
void BkDrawTrade(const long id, const int dir, const datetime t0, const double entry, const double stop, const double target,
                 const double lots, const datetime t1, const double exitPrice, const double result)
  {
   string p = BK_TR + IntegerToString(id) + "_";
   bool closed = t1 > 0;
   bool light = BkLightChart();
   color ink = light ? C'30,34,45' : C'235,238,245';
   color red = light ? C'200,40,50' : C'255,100,100';
   color green = light ? C'20,130,70' : C'80,220,140';
   datetime end = closed ? (datetime)MathMax((double)t1, (double)(t0 + PeriodSeconds())) : TimeCurrent() + PeriodSeconds() * 3;
   string side = dir > 0 ? "BUY" : "SELL";
   string opened = side + " " + DoubleToString(lots, 2) + " по " + DoubleToString(entry, _Digits);
   ENUM_ANCHOR_POINT stopSide = dir > 0 ? ANCHOR_LEFT_UPPER : ANCHOR_LEFT_LOWER;
   ENUM_ANCHOR_POINT targetSide = dir > 0 ? ANCHOR_LEFT_LOWER : ANCHOR_LEFT_UPPER;

   if(stop > 0.0) BkArea(p + "risk", t0, entry, end, stop, light ? C'255,226,226' : C'74,28,34', true, "Риск: стоп " + DoubleToString(stop, _Digits));
   if(target > 0.0)
     {
      BkArea(p + "reward", t0, entry, end, target, light ? C'214,244,226' : C'20,62,44', true, "Цель " + DoubleToString(target, _Digits));
      BkSegment(p + "tp", t0, target, end, target, green, STYLE_SOLID, 1, "Цель " + DoubleToString(target, _Digits));
     }
   BkSegment(p + "entry", t0, entry, end, entry, clrDodgerBlue, STYLE_SOLID, 2, opened);
   BkMark(p + "in", dir > 0 ? OBJ_ARROW_BUY : OBJ_ARROW_SELL, t0, entry, dir > 0 ? clrDodgerBlue : clrOrangeRed, opened);
   BkNote(p + "tin", t0, entry, opened, ink, ANCHOR_LEFT_LOWER);

   if(!closed)
     {
      if(target > 0.0) BkNote(p + "ttp", end, target, "Цель " + DoubleToString(target, _Digits), green, targetSide);
      return;
     }
   ObjectDelete(0, p + "ttp");
   ObjectDelete(0, p + "tsl");
   if(ObjectFind(0, p + "sl") >= 0) ObjectMove(0, p + "sl", 1, end, ObjectGetDouble(0, p + "sl", OBJPROP_PRICE, 1));
   color done = result >= 0.0 ? green : red;
   string total = (result >= 0.0 ? "+" : "") + DoubleToString(result, 2) + " " + AccountInfoString(ACCOUNT_CURRENCY);
   BkSegment(p + "path", t0, entry, t1, exitPrice, done, STYLE_DOT, 1, total);
   BkMark(p + "out", OBJ_ARROW, t1, exitPrice, done, "Выход " + DoubleToString(exitPrice, _Digits) + ", " + total);
   ObjectSetInteger(0, p + "out", OBJPROP_ARROWCODE, result >= 0.0 ? 252 : 251);   // галочка или крестик
   BkNote(p + "res", t1, exitPrice, "  " + total, done, stopSide);
  }

bool BkStillOpen(const long id)
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
      if(PositionGetTicket(i) != 0 && PositionGetInteger(POSITION_IDENTIFIER) == id) return true;
   return false;
  }

//--- стоп, с которым сделку открывали (потом он мог уехать за ценой)
double BkFirstStop(const long id)
  {
   if(!HistorySelectByPosition(id) || HistoryOrdersTotal() == 0) return 0.0;
   return HistoryOrderGetDouble(HistoryOrderGetTicket(0), ORDER_SL);
  }

void BkDrawOpen()
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(!BkMine(ticket)) continue;
      long id = PositionGetInteger(POSITION_IDENTIFIER);
      string p = BK_TR + IntegerToString(id) + "_";
      bool first = ObjectFind(0, p + "entry") < 0;
      int dir = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? 1 : -1;
      datetime t0 = (datetime)PositionGetInteger(POSITION_TIME);
      double entry = PositionGetDouble(POSITION_PRICE_OPEN);
      double now = PositionGetDouble(POSITION_SL);
      double target = PositionGetDouble(POSITION_TP);
      double lots = PositionGetDouble(POSITION_VOLUME);
      double stop = ObjectFind(0, p + "risk") >= 0 ? ObjectGetDouble(0, p + "risk", OBJPROP_PRICE, 1) : 0.0;
      if(first) stop = BkFirstStop(id);
      if(first && stop <= 0.0) stop = now;
      BkDrawTrade(id, dir, t0, entry, stop, target, lots, 0, 0.0, 0.0);
      if(first) BkSignalFrame(p, id, t0);
      if(now > 0.0)
        {
         datetime end = TimeCurrent() + PeriodSeconds() * 3;
         color red = BkLightChart() ? C'200,40,50' : C'255,100,100';
         string text = "Стоп " + DoubleToString(now, _Digits);
         BkSegment(p + "sl", t0, now, end, now, red, STYLE_SOLID, 1, text);
         BkNote(p + "tsl", end, now, text, red, dir > 0 ? ANCHOR_LEFT_UPPER : ANCHOR_LEFT_LOWER);
        }
     }
  }

void BkDrawClosed(const long id)
  {
   if(BkStillOpen(id) || !HistorySelectByPosition(id)) return;
   datetime t0 = 0, t1 = 0;
   double entry = 0.0, exitPrice = 0.0, result = 0.0, lots = 0.0;
   ulong order = 0;
   int dir = 0;
   for(int i = 0; i < HistoryDealsTotal(); i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0) continue;
      result += HistoryDealGetDouble(deal, DEAL_PROFIT) + HistoryDealGetDouble(deal, DEAL_SWAP) + HistoryDealGetDouble(deal, DEAL_COMMISSION);
      if((ENUM_DEAL_ENTRY)HistoryDealGetInteger(deal, DEAL_ENTRY) != DEAL_ENTRY_IN)
        {
         t1 = (datetime)HistoryDealGetInteger(deal, DEAL_TIME);
         exitPrice = HistoryDealGetDouble(deal, DEAL_PRICE);
        }
      else if(t0 == 0)
        {
         t0 = (datetime)HistoryDealGetInteger(deal, DEAL_TIME);
         entry = HistoryDealGetDouble(deal, DEAL_PRICE);
         lots = HistoryDealGetDouble(deal, DEAL_VOLUME);
         dir = HistoryDealGetInteger(deal, DEAL_TYPE) == DEAL_TYPE_BUY ? 1 : -1;
         order = (ulong)HistoryDealGetInteger(deal, DEAL_ORDER);
        }
     }
   if(t0 == 0 || t1 == 0) return;
   string p = BK_TR + IntegerToString(id) + "_";
   bool first = ObjectFind(0, p + "entry") < 0;
   BkDrawTrade(id, dir, t0, entry, HistoryOrderGetDouble(order, ORDER_SL), HistoryOrderGetDouble(order, ORDER_TP), lots, t1, exitPrice, result);
   if(first) BkSignalFrame(p, id, t0);
  }

//--- закрытые сделки перерисовываются, только когда в истории появилось новое
void BkDrawHistory()
  {
   if(TimeCurrent() == g_bkHistoryAt) return;
   g_bkHistoryAt = TimeCurrent();
   if(!HistorySelect(0, TimeCurrent() + 86400)) return;
   int total = HistoryDealsTotal();
   // позиции тоже в отметке: брокер может записать сделку в историю раньше, чем уберёт позицию
   int mark = total * 1000 + PositionsTotal();
   if(mark == g_bkSeenDeals) return;
   g_bkSeenDeals = mark;
   // закрытая сделка исчезает с графика: рисунок строится заново, и панель должна лечь поверх него
   ObjectsDeleteAll(0, BK_TR);
   g_bkObjects = 0;
   long ids[];
   int n = 0;
   for(int i = total - 1; i >= 0 && n < InpPastTrades; i--)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0 || HistoryDealGetString(deal, DEAL_SYMBOL) != _Symbol || (ulong)HistoryDealGetInteger(deal, DEAL_MAGIC) != InpMagic) continue;
      if((ENUM_DEAL_ENTRY)HistoryDealGetInteger(deal, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;
      ArrayResize(ids, n + 1, 64);
      ids[n++] = HistoryDealGetInteger(deal, DEAL_POSITION_ID);
     }
   for(int k = 0; k < n; k++) BkDrawClosed(ids[k]);
  }

void BkChartInit()
  {
   g_bkSeenDeals = -1;
   g_bkHistoryAt = 0;
   if(InpDrawTrades) ChartSetInteger(0, CHART_SHIFT, true);   // место справа под подписи
  }

void BkChartDraw()
  {
   if(!InpDrawTrades) return;
   BkDrawHistory();
   BkDrawOpen();
   ChartRedraw();
  }

void BkChartDelete() { ObjectsDeleteAll(0, BK_TR); }

#endif
