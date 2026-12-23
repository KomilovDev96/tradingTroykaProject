//+------------------------------------------------------------------+
//| BkTrade.mqh — открытие сделок, объём, ведение стопа               |
//+------------------------------------------------------------------+
#ifndef BK_TRADE_MQH
#define BK_TRADE_MQH

#include <Trade\Trade.mqh>
#include "BkPanel.mqh"
#include "BkSetup.mqh"

CTrade g_trade;

void BkTradeInit()
  {
   g_trade.SetExpertMagicNumber(InpMagic);
   g_trade.SetDeviationInPoints(InpDeviation);
   g_trade.SetTypeFillingBySymbol(_Symbol);
   g_trade.SetMarginMode();
  }

bool BkHedging() { return (ENUM_ACCOUNT_MARGIN_MODE)AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING; }

bool BkMine(const ulong ticket)
  {
   return ticket != 0 && PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagic;
  }

int BkPositions()
  {
   int n = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
      if(BkMine(PositionGetTicket(i))) n++;
   return n;
  }

double BkProfit()
  {
   double sum = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
      if(BkMine(PositionGetTicket(i))) sum += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
   return sum;
  }

double BkNormLots(double lots)
  {
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step > 0) lots = MathFloor(lots / step + 1e-9) * step;
   return NormalizeDouble(MathMin(mx, MathMax(mn, lots)), 4);
  }

//--- объём: фиксированный или от риска (расстояние до стопа в цене)
double BkLots(const double slDistance)
  {
   if(g_set.risk <= 0.0 || slDistance <= 0.0) return BkNormLots(g_set.lot);
   double tickSize = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double tickValue = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   if(tickSize <= 0.0 || tickValue <= 0.0) return BkNormLots(g_set.lot);
   double money = AccountInfoDouble(ACCOUNT_BALANCE) * g_set.risk / 100.0;
   return BkNormLots(money / (slDistance / tickSize * tickValue));
  }

//+------------------------------------------------------------------+
//| План ведения стопа хранится в глобальных переменных по тикету     |
//+------------------------------------------------------------------+
string BkPosKey(const ulong ticket, const string what) { return StringFormat("BKP%I64u.%I64u.%s", InpMagic, ticket, what); }

void BkStorePlan(const ulong ticket, const BkSetup &s)
  {
   GlobalVariableSet(BkPosKey(ticket, "m"), s.mode);
   GlobalVariableSet(BkPosKey(ticket, "a"), s.a);
   GlobalVariableSet(BkPosKey(ticket, "b"), s.b);
   GlobalVariableSet(BkPosKey(ticket, "c"), s.c);
   GlobalVariableSet(BkPosKey(ticket, "t"), (double)s.signalTime);   // для рамки свечей сигнала на графике
  }

bool BkHasPlan(const ulong ticket) { return GlobalVariableCheck(BkPosKey(ticket, "m")); }

//--- почему сделка не открыта (или пусто, если открыта)
string BkRefusal(const BkSetup &s, const double price)
  {
   if(!g_set.trading) return "торговля выключена на панели";
   if(s.dir > 0 && !g_set.buy) return "BUY выключен";
   if(s.dir < 0 && !g_set.sell) return "SELL выключен";
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED)) return "алго-трейдинг выключен";
   if(BkNewsBlocked()) return "важная новость";
   double spread = SymbolInfoDouble(_Symbol, SYMBOL_ASK) - SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(g_set.maxSpread > 0.0 && spread > g_set.maxSpread) return "большой спред";
   if(BkHedging())
     {
      if(BkPositions() >= g_set.maxPos) return "уже открыто максимум позиций";
     }
   else if(PositionSelect(_Symbol)) return "на неттинг-счёте уже есть позиция по символу";
   double minDist = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   if(s.sl <= 0.0 || s.dir * (price - s.sl) <= minDist) return "стоп слишком близко к цене";
   if(s.tp > 0.0 && s.dir * (s.tp - price) <= minDist) return "цель слишком близко к цене";
   return "";
  }

bool BkOpen(const BkSetup &s)
  {
   double price = s.dir > 0 ? SymbolInfoDouble(_Symbol, SYMBOL_ASK) : SymbolInfoDouble(_Symbol, SYMBOL_BID);
   string side = s.dir > 0 ? "BUY" : "SELL";
   string why = BkRefusal(s, price);
   if(why != "")
     {
      PrintFormat("%s: сигнал %s пропущен — %s", BK_TAG, side, why);
      g_bkStatus = "Сигнал " + side + " пропущен: " + why;
      return false;
     }
   double sl = NormalizeDouble(s.sl, _Digits);
   double tp = s.tp > 0.0 ? NormalizeDouble(s.tp, _Digits) : 0.0;
   double lots = BkLots(MathAbs(price - sl));
   bool ok = s.dir > 0 ? g_trade.Buy(lots, _Symbol, 0.0, sl, tp, BK_TAG) : g_trade.Sell(lots, _Symbol, 0.0, sl, tp, BK_TAG);
   if(!ok || (g_trade.ResultRetcode() != TRADE_RETCODE_DONE && g_trade.ResultRetcode() != TRADE_RETCODE_PLACED))
     {
      PrintFormat("%s: открыть %s не удалось: %u %s", BK_TAG, side, g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
      g_bkStatus = "Брокер отклонил сделку: " + g_trade.ResultRetcodeDescription();
      return false;
     }
   PrintFormat("%s: %s %.2f по %s, SL %s, TP %s", BK_TAG, side, lots, DoubleToString(price, _Digits), DoubleToString(sl, _Digits), DoubleToString(tp, _Digits));
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(BkMine(ticket) && !BkHasPlan(ticket)) BkStorePlan(ticket, s);
     }
   g_bkStatus = "Открыта позиция " + side;
   return true;
  }

//+------------------------------------------------------------------+
//| Ступенчатый стоп всех своих позиций                               |
//+------------------------------------------------------------------+
void BkManage()
  {
   double minDist = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(!BkMine(ticket) || !BkHasPlan(ticket)) continue;
      int mode = (int)GlobalVariableGet(BkPosKey(ticket, "m"));
      if(mode == 0) continue;
      int dir = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? 1 : -1;
      double entry = PositionGetDouble(POSITION_PRICE_OPEN);
      double price = dir > 0 ? SymbolInfoDouble(_Symbol, SYMBOL_BID) : SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      double locked = BkLocked(mode, GlobalVariableGet(BkPosKey(ticket, "a")), GlobalVariableGet(BkPosKey(ticket, "b")), GlobalVariableGet(BkPosKey(ticket, "c")), dir * (price - entry));
      if(locked < 0.0) continue;
      double want = NormalizeDouble(entry + dir * locked, _Digits);
      double sl = PositionGetDouble(POSITION_SL);
      if(sl > 0.0 && dir * (want - sl) < _Point / 2) continue;          // стоп двигается только в прибыль
      if(minDist > 0.0 && dir * (price - want) <= minDist) continue;    // брокер не примет: на следующем тике
      if(!g_trade.PositionModify(ticket, want, PositionGetDouble(POSITION_TP)))
         PrintFormat("%s: стоп %I64u не сдвинут: %u %s", BK_TAG, ticket, g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
     }
  }

void BkCloseAll()
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(BkMine(ticket) && !g_trade.PositionClose(ticket))
         PrintFormat("%s: не закрылась %I64u: %u %s", BK_TAG, ticket, g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
     }
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      ulong order = OrderGetTicket(i);
      if(order != 0 && OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == InpMagic) g_trade.OrderDelete(order);
     }
  }

//--- уровень или зона на графике (время в UTC)
void BkHLine(const string name, const double price, const color clr, const string text, const ENUM_LINE_STYLE style = STYLE_DASH)
  {
   string n = "BKLV_" + name;
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_HLINE, 0, 0, price);
   ObjectSetDouble(0, n, OBJPROP_PRICE, price);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_STYLE, style);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_TOOLTIP, text + " " + DoubleToString(price, _Digits));
  }

void BkBox(const string name, const long sinceUtc, const double top, const double bottom, const color clr, const string text)
  {
   string n = "BKLV_" + name;
   datetime t1 = (datetime)(sinceUtc + g_bkOffset), t2 = TimeCurrent() + 3600 * 12;
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_RECTANGLE, 0, t1, top, t2, bottom);
   ObjectSetInteger(0, n, OBJPROP_TIME, 0, t1);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 0, top);
   ObjectSetInteger(0, n, OBJPROP_TIME, 1, t2);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 1, bottom);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_FILL, true);
   ObjectSetInteger(0, n, OBJPROP_BACK, true);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, n, OBJPROP_TOOLTIP, text);
  }

void BkClearLevels() { ObjectsDeleteAll(0, "BKLV_"); }

#endif
