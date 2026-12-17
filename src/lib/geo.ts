const EARTH_RADIUS_KM = 6371;

// Localização padrão da plataforma (Rio de Janeiro, onde o Showcase nasceu).
// Antes era São Paulo hardcoded em vários lugares; centralizar aqui evita
// que um evento ou contratação sem localização caia em SP por engano.
export const DEFAULT_LOCATION = { lat: -22.9068, lng: -43.1729 } as const;

export interface GeographicBoundingBox {
  minLatitude: number;
  maxLatitude: number;
  longitudeRanges: { min: number; max: number }[] | null;
}

export function geographicBoundingBox(
  latitude: number,
  longitude: number,
  radiusKm: number,
): GeographicBoundingBox {
  const angularDistance = radiusKm / EARTH_RADIUS_KM;
  const latitudeRadians = (latitude * Math.PI) / 180;
  const latitudeDelta = (angularDistance * 180) / Math.PI;
  const minLatitude = Math.max(-90, latitude - latitudeDelta);
  const maxLatitude = Math.min(90, latitude + latitudeDelta);

  if (
    minLatitude === -90 ||
    maxLatitude === 90 ||
    angularDistance >= Math.PI ||
    angularDistance >= Math.PI / 2 - Math.abs(latitudeRadians)
  ) {
    return { minLatitude, maxLatitude, longitudeRanges: null };
  }

  const longitudeDelta =
    (Math.asin(Math.sin(angularDistance) / Math.cos(latitudeRadians)) * 180) / Math.PI;
  const minLongitude = longitude - longitudeDelta;
  const maxLongitude = longitude + longitudeDelta;
  if (minLongitude < -180) {
    return {
      minLatitude,
      maxLatitude,
      longitudeRanges: [
        { min: -180, max: maxLongitude },
        { min: minLongitude + 360, max: 180 },
      ],
    };
  }
  if (maxLongitude > 180) {
    return {
      minLatitude,
      maxLatitude,
      longitudeRanges: [
        { min: minLongitude, max: 180 },
        { min: -180, max: maxLongitude - 360 },
      ],
    };
  }
  return {
    minLatitude,
    maxLatitude,
    longitudeRanges: [{ min: minLongitude, max: maxLongitude }],
  };
}

export function haversineDistanceKm(
  latitudeOne: number,
  longitudeOne: number,
  latitudeTwo: number,
  longitudeTwo: number
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(latitudeTwo - latitudeOne);
  const longitudeDelta = toRadians(longitudeTwo - longitudeOne);
  const latitudeOneRadians = toRadians(latitudeOne);
  const latitudeTwoRadians = toRadians(latitudeTwo);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeOneRadians) *
      Math.cos(latitudeTwoRadians) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}