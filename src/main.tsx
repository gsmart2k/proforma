import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/courier-prime/latin-400.css";
import "@fontsource/courier-prime/latin-700.css";
import "./style.css";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { StoreProvider, useApp } from "./lib/store";
import { BankCopy } from "./pages/BankCopy";
import { Check } from "./pages/Check";
import { Desk } from "./pages/Desk";
import { Home } from "./pages/Home";
import { CashOut, TopUp } from "./pages/Move";
import { Pay } from "./pages/Pay";
import { PaymentPage } from "./pages/Payment";
import { AddSupplier, Join } from "./pages/Suppliers";
import { SupplierCopy } from "./pages/SupplierCopy";
import { WhoSees } from "./pages/WhoSees";
import { Screen } from "./ui";

function Pages() {
  const { ready } = useApp();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (!ready) return null;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/desk" element={<Desk />} />
      <Route path="/pay" element={<Pay />} />
      <Route path="/payment/:id" element={<PaymentPage />} />
      <Route path="/payment/:id/bank" element={<BankCopy />} />
      <Route path="/top-up" element={<TopUp />} />
      <Route path="/cash-out" element={<CashOut />} />
      <Route path="/supplier" element={<AddSupplier />} />
      <Route path="/join" element={<Join />} />
      <Route path="/copy" element={<SupplierCopy />} />
      <Route path="/check" element={<Check />} />
      <Route path="/who-sees-what" element={<WhoSees />} />
      <Route path="*" element={<Screen title="Page not found"><Link className="button" to="/">Go home</Link></Screen>} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><StoreProvider><BrowserRouter><Pages /></BrowserRouter></StoreProvider></StrictMode>,
);
