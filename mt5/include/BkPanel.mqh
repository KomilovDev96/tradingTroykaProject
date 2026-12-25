//+------------------------------------------------------------------+
//| BkPanel.mqh — визуальные настройки прямо на графике               |
//| Всё, что изменено на панели, запоминается и переживает перезапуск. |
//| Если поменять то же самое в окне параметров советника (или        |
//| загрузить .set), действует значение из окна.                      |
//+------------------------------------------------------------------+
#ifndef BK_PANEL_MQH
#define BK_PANEL_MQH

#include "BkBase.mqh"

struct BkSettings
  {
   bool   trading;
   double lot;
   double risk;
   bool   buy;
   bool   sell;
   int    maxPos;
   double maxSpread;
  };

BkSettings g_set;
bool       g_bkCloseRequested = false;

//--- готовность следующего входа: стратегия задаёт через BkProgress, 0 шагов = полоски нет
int        g_bkStep = 0, g_bkSteps = 0, g_bkStepDir = 0;
string     g_bkStepText = "";

void BkProgress(const int step, const int steps, const int dir, const string text)
  {
   g_bkStep = step;
   g_bkSteps = steps;
   g_bkStepDir = dir;
   g_bkStepText = text;
  }

//--- свои настройки стратегии, которые тоже видны на панели
#define BK_MAX_PARAMS 6
int    g_bkParams = 0;
string g_bkParamKey[BK_MAX_PARAMS];
string g_bkParamLabel[BK_MAX_PARAMS];
double g_bkParamValue[BK_MAX_PARAMS];
double g_bkParamInput[BK_MAX_PARAMS];

#define BK_UI "BKUI_"
bool     g_bkMin     = false;
datetime g_bkArm     = 0;      // «Закрыть всё» нажато один раз
string   g_bkTitle   = "";
int      g_bkDigitsSpread = 2;

//+------------------------------------------------------------------+
string BkKey(const string name) { return StringFormat("BKS%I64u.%s.%s", InpMagic, _Symbol, name); }

//--- значение панели живёт, пока не изменили то же самое в параметрах советника
double BkRestore(const string name, const double input_value)
  {
   string key = BkKey(name);
   if(MQLInfoInteger(MQL_TESTER)) return input_value;
   if(GlobalVariableCheck(key) && GlobalVariableCheck(key + ".in") && MathAbs(GlobalVariableGet(key + ".in") - input_value) < 1e-9)
      return GlobalVariableGet(key);
   GlobalVariableSet(key, input_value);
   GlobalVariableSet(key + ".in", input_value);
   return input_value;
  }

void BkRemember(const string name, const double value)
  {
   if(!MQLInfoInteger(MQL_TESTER)) GlobalVariableSet(BkKey(name), value);
  }

void BkSettingsInit()
  {
   g_set.trading   = BkRestore("trading", InpEnableTrading ? 1 : 0) > 0.5;
   g_set.lot       = BkRestore("lot", InpFixedLot);
   g_set.risk      = BkRestore("risk", InpRiskPercent);
   g_set.buy       = BkRestore("buy", InpAllowBuy ? 1 : 0) > 0.5;
   g_set.sell      = BkRestore("sell", InpAllowSell ? 1 : 0) > 0.5;
   g_set.maxPos    = (int)BkRestore("maxpos", InpMaxPositions);
   g_set.maxSpread = BkRestore("spread", InpMaxSpread);
   g_bkMin         = !MQLInfoInteger(MQL_TESTER) && GlobalVariableCheck(BkKey("min")) && GlobalVariableGet(BkKey("min")) > 0.5;
   g_bkParams      = 0;
  }

//--- зарегистрировать настройку стратегии; возвращает номер для BkP()
int BkParam(const string key, const string label, const double input_value)
  {
   if(g_bkParams >= BK_MAX_PARAMS) return BK_MAX_PARAMS - 1;
   int i = g_bkParams++;
   g_bkParamKey[i] = key;
   g_bkParamLabel[i] = label;
   g_bkParamInput[i] = input_value;
   g_bkParamValue[i] = BkRestore(key, input_value);
   return i;
  }

double BkP(const int i) { return g_bkParamValue[i]; }

//+------------------------------------------------------------------+
//| Рисование                                                         |
//+------------------------------------------------------------------+
void BkRect(const string name, const int x, const int y, const int w, const int h, const color bg, const color border)
  {
   string n = BK_UI + name;
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_RECTANGLE_LABEL, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_BORDER_TYPE, BORDER_FLAT);
   ObjectSetInteger(0, n, OBJPROP_COLOR, border);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_BACK, false);
  }

void BkText(const string name, const int x, const int y, const string text, const color clr, const int size = 9, const string font = "Segoe UI")
  {
   string n = BK_UI + name;
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_LABEL, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetString(0, n, OBJPROP_TEXT, text == "" ? " " : text);
   ObjectSetString(0, n, OBJPROP_FONT, font);
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
  }

void BkButton(const string name, const int x, const int y, const int w, const int h, const string text, const color bg, const color fg = clrWhite)
  {
   string n = BK_UI + name;
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_BUTTON, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_FONT, "Segoe UI");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 9);
   ObjectSetInteger(0, n, OBJPROP_COLOR, fg);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
  }

void BkEdit(const string name, const int x, const int y, const int w, const string text)
  {
   string n = BK_UI + name;
   bool made = false;
   if(ObjectFind(0, n) < 0)
     {
      ObjectCreate(0, n, OBJ_EDIT, 0, 0, 0);
      made = true;
     }
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, 19);
   ObjectSetString(0, n, OBJPROP_FONT, "Consolas");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 9);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, C'38,42,54');
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, C'70,76,96');
   ObjectSetInteger(0, n, OBJPROP_ALIGN, ALIGN_RIGHT);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   // поле, в котором печатают, не переписывается на каждом тике
   static string shown[];
   static string names[];
   int i = 0;
   for(; i < ArraySize(names); i++)
      if(names[i] == n) break;
   if(i == ArraySize(names))
     {
      ArrayResize(names, i + 1);
      ArrayResize(shown, i + 1);
      names[i] = n;
      shown[i] = "";
     }
   if(made || shown[i] != text)
     {
      ObjectSetString(0, n, OBJPROP_TEXT, text);
      shown[i] = text;
     }
  }

string BkNum(const double v)
  {
   string s = DoubleToString(v, 5);
   if(StringFind(s, ".") >= 0)
     {
      while(StringLen(s) > 0 && StringGetCharacter(s, StringLen(s) - 1) == '0') s = StringSubstr(s, 0, StringLen(s) - 1);
      if(StringGetCharacter(s, StringLen(s) - 1) == '.') s = StringSubstr(s, 0, StringLen(s) - 1);
     }
   return s;
  }

//+------------------------------------------------------------------+
//| Чтобы на панель ничего не ложилось                                 |
//+------------------------------------------------------------------+
int  g_bkObjects = 0;                              // объектов на графике после прошлой отрисовки панели
long g_bkHistoryWas = -1, g_bkForegroundWas = -1;  // настройки графика до запуска; -1 — не трогали

void BkPanelOnTop()
  {
   // стрелки сделок терминала и свечи «поверх объектов» закрывают панель: пока она есть, они выключены
   if(g_bkHistoryWas < 0) g_bkHistoryWas = ChartGetInteger(0, CHART_SHOW_TRADE_HISTORY);
   if(g_bkForegroundWas < 0) g_bkForegroundWas = ChartGetInteger(0, CHART_FOREGROUND);
   ChartSetInteger(0, CHART_SHOW_TRADE_HISTORY, false);
   ChartSetInteger(0, CHART_FOREGROUND, false);
   // новый объект рисуется поверх старых: появился новый — панель создаётся заново, уже над ним
   if(ObjectsTotal(0) > g_bkObjects) ObjectsDeleteAll(0, BK_UI);
  }

//+------------------------------------------------------------------+
//| Вся панель. positions и profit считает вызывающий                  |
//+------------------------------------------------------------------+
void BkPanelDraw(const int positions, const double profit)
  {
   if(!InpShowPanel) return;
   if(MQLInfoInteger(MQL_TESTER) && !MQLInfoInteger(MQL_VISUAL_MODE)) return;
   BkPanelOnTop();
   const color bg = C'22,25,34', line = C'56,62,82', text = C'214,218,230', muted = C'140,148,170';
   const color green = C'34,139,94', red = C'178,60,70', blue = C'52,101,200', grey = C'70,76,96';
   int x = 8, y = 22, w = 276;

   if(g_bkMin)
     {
      ObjectsDeleteAll(0, BK_UI);
      BkRect("bg", x, y, w, 26, bg, line);
      BkText("title", x + 8, y + 5, g_bkTitle, text, 10, "Segoe UI Semibold");
      BkButton("min", x + w - 26, y + 3, 22, 20, "+", grey);
      g_bkObjects = ObjectsTotal(0);
      ChartRedraw();
      return;
     }

   // высота считается один раз: если менять её по ходу рисования, низ панели дёргается
   int h = 253 + g_bkParams * 23 + (g_bkSteps > 0 ? 30 : 0);
   BkRect("bg", x, y, w, h, bg, line);
   BkText("title", x + 8, y + 5, g_bkTitle, text, 10, "Segoe UI Semibold");
   BkButton("min", x + w - 26, y + 3, 22, 20, "–", grey);
   int cy = y + 28;
   bool algo = (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) && (bool)MQLInfoInteger(MQL_TRADE_ALLOWED);
   string status = algo ? g_bkStatus : "Включите «Алго-трейдинг»!";
   BkText("status", x + 8, cy, StringSubstr(status, 0, 62), algo ? text : C'240,180,60');
   BkText("info", x + 8, cy + 16, StringSubstr(g_bkInfo, 0, 62), muted, 8);
   cy += 36;

   if(g_bkSteps > 0)
     {
      BkText("step", x + 8, cy, g_bkStepText, text, 8);
      int sw = (w - 16 - (g_bkSteps - 1) * 4) / g_bkSteps;
      for(int i = 0; i < g_bkSteps; i++)
        {
         color fill = i < g_bkStep ? (g_bkStepDir < 0 ? red : green) : line;
         BkRect("seg" + IntegerToString(i), x + 8 + i * (sw + 4), cy + 17, sw, 7, fill, fill);
        }
      cy += 30;
     }

   BkButton("trading", x + 8, cy, w - 16, 22, g_set.trading ? "Торговля: ВКЛЮЧЕНА" : "Торговля: ВЫКЛЮЧЕНА", g_set.trading ? green : red);
   cy += 26;
   BkButton("buy", x + 8, cy, 128, 20, g_set.buy ? "BUY: да" : "BUY: нет", g_set.buy ? blue : grey);
   BkButton("sell", x + 140, cy, 128, 20, g_set.sell ? "SELL: да" : "SELL: нет", g_set.sell ? blue : grey);
   cy += 26;

   bool byRisk = g_set.risk > 0.0;
   BkButton("mode", x + 8, cy, 128, 19, byRisk ? "Риск, % баланса" : "Фиксированный лот", grey);
   BkButton("minus", x + 140, cy, 22, 19, "-", grey);
   BkEdit("size", x + 164, cy, 80, BkNum(byRisk ? g_set.risk : g_set.lot));
   BkButton("plus", x + 246, cy, 22, 19, "+", grey);
   cy += 23;
   BkText("lmax", x + 8, cy + 2, "Позиций одновременно", muted);
   BkEdit("maxpos", x + 188, cy, 80, IntegerToString(g_set.maxPos));
   cy += 23;
   BkText("lspr", x + 8, cy + 2, "Макс. спред (0 = любой)", muted);
   BkEdit("spread", x + 188, cy, 80, BkNum(g_set.maxSpread));
   cy += 23;
   for(int i = 0; i < g_bkParams; i++)
     {
      BkText("lp" + IntegerToString(i), x + 8, cy + 2, g_bkParamLabel[i], muted);
      BkEdit("p" + IntegerToString(i), x + 188, cy, 80, BkNum(g_bkParamValue[i]));
      cy += 23;
     }

   double spread = SymbolInfoDouble(_Symbol, SYMBOL_ASK) - SymbolInfoDouble(_Symbol, SYMBOL_BID);
   BkText("pos", x + 8, cy + 2, StringFormat("Позиций: %d   P/L: %.2f %s", positions, profit, AccountInfoString(ACCOUNT_CURRENCY)),
          profit > 0 ? C'90,210,140' : (profit < 0 ? C'240,110,120' : text));
   BkText("sprnow", x + 8, cy + 19, "Спред сейчас: " + BkNum(NormalizeDouble(spread, _Digits)), muted, 8);
   cy += 38;
   bool armed = g_bkArm != 0 && TimeLocal() - g_bkArm <= 5;
   BkButton("close", x + 8, cy, w - 16, 22, armed ? "Нажмите ещё раз, чтобы закрыть всё" : "Закрыть все позиции робота", armed ? red : grey);
   g_bkObjects = ObjectsTotal(0);
   ChartRedraw();
  }

//+------------------------------------------------------------------+
//| Нажатия и ввод                                                    |
//+------------------------------------------------------------------+
void BkSetSize(const double v)
  {
   if(g_set.risk > 0.0)
     {
      g_set.risk = MathMax(0.1, MathMin(100.0, v));
      BkRemember("risk", g_set.risk);
     }
   else
     {
      double mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
      g_set.lot = NormalizeDouble(MathMax(mn, MathMin(mx, v)), 4);
      BkRemember("lot", g_set.lot);
     }
  }

void BkClick(const string name)
  {
   if(name == "min")
     {
      g_bkMin = !g_bkMin;
      BkRemember("min", g_bkMin ? 1 : 0);
      ObjectsDeleteAll(0, BK_UI);
     }
   else if(name == "trading")
     {
      g_set.trading = !g_set.trading;
      BkRemember("trading", g_set.trading ? 1 : 0);
     }
   else if(name == "buy")
     {
      g_set.buy = !g_set.buy;
      BkRemember("buy", g_set.buy ? 1 : 0);
     }
   else if(name == "sell")
     {
      g_set.sell = !g_set.sell;
      BkRemember("sell", g_set.sell ? 1 : 0);
     }
   else if(name == "mode")
     {
      g_set.risk = g_set.risk > 0.0 ? 0.0 : 1.0;
      BkRemember("risk", g_set.risk);
     }
   else if(name == "minus" || name == "plus")
     {
      double step = g_set.risk > 0.0 ? 0.5 : MathMax(0.01, SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP));
      BkSetSize((g_set.risk > 0.0 ? g_set.risk : g_set.lot) + (name == "plus" ? step : -step));
     }
   else if(name == "close")
     {
      if(g_bkArm != 0 && TimeLocal() - g_bkArm <= 5)
        {
         g_bkCloseRequested = true;
         g_bkArm = 0;
        }
      else
         g_bkArm = TimeLocal();
     }
  }

void BkTyped(const string name)
  {
   string s = ObjectGetString(0, BK_UI + name, OBJPROP_TEXT);
   StringReplace(s, ",", ".");
   double v = StringToDouble(s);
   if(name == "size" && v > 0) BkSetSize(v);
   else if(name == "maxpos" && v >= 1)
     {
      g_set.maxPos = (int)MathMin(v, 20);
      BkRemember("maxpos", g_set.maxPos);
     }
   else if(name == "spread" && v >= 0)
     {
      g_set.maxSpread = v;
      BkRemember("spread", v);
     }
   else if(StringLen(name) == 2 && StringGetCharacter(name, 0) == 'p')
     {
      int i = (int)StringToInteger(StringSubstr(name, 1));
      if(i >= 0 && i < g_bkParams && v >= 0)
        {
         g_bkParamValue[i] = v;
         BkRemember(g_bkParamKey[i], v);
        }
     }
   ObjectSetString(0, BK_UI + name, OBJPROP_TEXT, "");   // перерисуется принятое значение
   ObjectDelete(0, BK_UI + name);
  }

//--- из OnChartEvent; true — панель надо перерисовать
bool BkPanelEvent(const int id, const string &sparam)
  {
   if(StringFind(sparam, BK_UI) != 0) return false;
   string name = StringSubstr(sparam, StringLen(BK_UI));
   if(id == CHARTEVENT_OBJECT_CLICK)
     {
      if(ObjectGetInteger(0, sparam, OBJPROP_TYPE) != OBJ_BUTTON) return false;
      ObjectSetInteger(0, sparam, OBJPROP_STATE, false);
      BkClick(name);
      return true;
     }
   if(id == CHARTEVENT_OBJECT_ENDEDIT)
     {
      BkTyped(name);
      return true;
     }
   return false;
  }

//--- в визуальном тестере события графика не приходят: кнопки опрашиваются на тиках
void BkPanelPoll()
  {
   if(!MQLInfoInteger(MQL_VISUAL_MODE)) return;
   for(int i = ObjectsTotal(0) - 1; i >= 0; i--)
     {
      string n = ObjectName(0, i);
      if(StringFind(n, BK_UI) != 0 || ObjectGetInteger(0, n, OBJPROP_TYPE) != OBJ_BUTTON || !ObjectGetInteger(0, n, OBJPROP_STATE)) continue;
      ObjectSetInteger(0, n, OBJPROP_STATE, false);
      BkClick(StringSubstr(n, StringLen(BK_UI)));
     }
  }

void BkPanelDelete()
  {
   ObjectsDeleteAll(0, BK_UI);
   if(g_bkHistoryWas >= 0) ChartSetInteger(0, CHART_SHOW_TRADE_HISTORY, g_bkHistoryWas);
   if(g_bkForegroundWas >= 0) ChartSetInteger(0, CHART_FOREGROUND, g_bkForegroundWas);
   g_bkHistoryWas = g_bkForegroundWas = -1;
   g_bkObjects = 0;
  }

#endif
