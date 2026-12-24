import { createContext, useContext, useMemo } from "react";

// The one shared data source for every layer: the laid-out city plus the
// hover state. A new layer (glow, fires, cars, ...) reads what it needs with
// useCity() and never has to touch the other layers or City.jsx props.
const CityContext = createContext(null);

export function CityProvider({ city, hover, setHover, children }) {
  const value = useMemo(
    () => ({
      city,
      // Scene scale: the city size, but never below 20 so tiny repos still
      // get sensible lights, fog and ground.
      scale: Math.max(city.size, 20),
      hover,
      setHover,
    }),
    [city, hover, setHover],
  );
  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}

export function useCity() {
  const v = useContext(CityContext);
  if (!v) throw new Error("useCity() must be used inside <CityProvider>");
  return v;
}
