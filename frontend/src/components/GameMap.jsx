import { useEffect, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
  useMapEvents,
  ScaleControl,
} from "react-leaflet";
import { Icon } from "leaflet";
import "leaflet/dist/leaflet.css";
import GuessHistoryOverlay from "./GuessHistoryOverlay";
import { convertDistance, getDistanceUnit } from "../utils/distanceUtils";
import {
  createNumberedMarkerIcon,
  createPendingMarkerIcon,
  createAnswerMarkerIcon,
  tileProviders,
  discordTileProvider,
  wrapLng,
  WORLD_COPY_OFFSETS,
} from "../utils/mapUtils";
import { getTemperatureLabel, formatLocationName } from "../utils/gameUtils";

import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete Icon.Default.prototype._getIconUrl;
Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

// Leaflet only notices window resizes; side ads change the map's width too
const MapResizer = () => {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
};

// Component to handle map clicks
const MapClickHandler = ({ onMapClick, tempMarker }) => {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.wrap());
    },
  });

  const pendingIcon = createPendingMarkerIcon();

  return tempMarker
    ? WORLD_COPY_OFFSETS.map((offset) => (
        <Marker
          key={offset}
          position={[tempMarker.lat, tempMarker.lng + offset]}
          draggable={true}
          icon={pendingIcon}
          eventHandlers={{
            dragend(e) {
              const marker = e.target;
              const position = marker.getLatLng();
              onMapClick(position.wrap());
            },
          }}
        />
      ))
    : null;
};

const GameMap = ({
  guesses,
  answer,
  onMapClick,
  tempMarker,
  useKm = true,
  isDiscord = false,
  gameMode = "hard",
  isHistoryExpanded,
  onHistoryToggle,
}) => {
  const center = [20, 0];
  const zoom = 2;

  const [currentProviderIndex, setCurrentProviderIndex] = useState(0);
  const [tileKey, setTileKey] = useState(0);

  const distanceUnit = getDistanceUnit(useKm);

  // Handle tile loading errors by switching to next provider
  const handleTileError = () => {
    console.warn(
      `Tile provider ${tileProviders[currentProviderIndex].name} failed, trying fallback...`
    );

    const nextIndex = (currentProviderIndex + 1) % tileProviders.length;

    // Prevent infinite loop - if we've tried all providers, stop
    if (nextIndex !== 0 || currentProviderIndex === 0) {
      setCurrentProviderIndex(nextIndex);
      setTileKey((prev) => prev + 1); // Force TileLayer remount
    }
  };

  // Use local proxy if in Discord to avoid CSP issues, otherwise use current provider
  const currentProvider = isDiscord
    ? discordTileProvider
    : tileProviders[currentProviderIndex];
  // The map fills the page, so its credits line doubles as the footer
  const attribution = isDiscord
    ? currentProvider.attribution
    : `${currentProvider.attribution} | <a href="/about.html">About</a> | <a href="/privacy.html">Privacy</a>`;

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={true}
        worldCopyJump={true}
        className="h-full w-full z-0"
      >
        <TileLayer
          key={tileKey}
          attribution={attribution}
          url={currentProvider.url}
          {...currentProvider.options}
          eventHandlers={{
            tileerror: handleTileError,
          }}
        />
        <MapResizer />
        <ScaleControl
          key={`scale-${useKm}`}
          position="topleft"
          metric={useKm}
          imperial={!useKm}
          maxWidth={250}
        />

        {/* Handle map clicks and show temp marker */}
        {onMapClick && (
          <MapClickHandler
            onMapClick={onMapClick}
            tempMarker={tempMarker}
          />
        )}

        {/* Render guess markers with numbers */}
        {guesses.map((guess, index) => {
          const guessNumber = index + 1;
          const numberedIcon = createNumberedMarkerIcon(
            guessNumber,
            getTemperatureLabel(guess.distance).hex
          );

          return WORLD_COPY_OFFSETS.map((offset) => (
            <Marker
              key={`${index}:${offset}`}
              position={[guess.lat, wrapLng(guess.lng) + offset]}
              icon={numberedIcon}
            >
              <Popup>
                <div className="min-w-[140px]">
                  <p className="text-xs text-ink-faint">Guess {guessNumber}</p>
                  <p className="font-semibold text-ink leading-snug">
                    {formatLocationName(guess)}
                  </p>
                  <p className="text-sm text-ink-soft tabular-nums mt-0.5">
                    {convertDistance(guess.distance, useKm).toLocaleString()}{" "}
                    {distanceUnit} away
                  </p>
                </div>
              </Popup>
            </Marker>
          ));
        })}

        {/* Show answer marker when game is complete */}
        {answer &&
          WORLD_COPY_OFFSETS.map((offset) => (
            <Marker
              key={`answer:${offset}`}
              position={[answer.lat, wrapLng(answer.lng) + offset]}
              icon={createAnswerMarkerIcon()}
              zIndexOffset={1000}
            >
              <Popup>
                <div className="min-w-[140px]">
                  <p className="text-xs font-semibold text-heat-found">
                    The answer
                  </p>
                  <p className="font-semibold text-ink leading-snug">
                    {answer.name}
                  </p>
                  <p className="text-sm text-ink-soft">{answer.country}</p>
                </div>
              </Popup>
            </Marker>
          ))}

        {/* Draw lines from guesses to answer */}
        {answer &&
          guesses.map((guess, index) =>
            WORLD_COPY_OFFSETS.map((offset) => (
              <Polyline
                key={`line-${index}:${offset}`}
                positions={[
                  [guess.lat, wrapLng(guess.lng) + offset],
                  [answer.lat, wrapLng(answer.lng) + offset],
                ]}
                pathOptions={{
                  color: getTemperatureLabel(guess.distance).hex,
                  weight: 2,
                  opacity: 0.7,
                  dashArray: "2, 6",
                  lineCap: "round",
                }}
              />
            ))
          )}
      </MapContainer>

      {/* Guess History Overlay */}
      <GuessHistoryOverlay
        guesses={guesses}
        useKm={useKm}
        gameMode={gameMode}
        isExpanded={isHistoryExpanded}
        onToggleExpand={onHistoryToggle}
      />
    </div>
  );
};

export default GameMap;
