import React from 'react';
import { MapContainer, TileLayer, Polygon, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { OfficialAlert } from '../types';

interface MapProps {
  alerts: OfficialAlert[];
}

const Map: React.FC<MapProps> = ({ alerts }) => {
  const center: [number, number] = [17.3850, 78.4867]; // Hyderabad

  return (
    <MapContainer center={center} zoom={13} style={{ height: '500px', width: '100%' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {alerts.map(alert => (
        alert.polygon && (
          <Polygon 
            positions={alert.polygon.split(' ').map(p => p.split(',').map(Number) as [number, number])} 
            color={alert.inServiceArea ? 'red' : 'blue'} 
            key={alert.id}
          >
            <Popup>{alert.headline}</Popup>
          </Polygon>
        )
      ))}
    </MapContainer>
  );
};

export default Map;
