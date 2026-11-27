fetch('http://localhost:3000/api/disaster-status')
  .then(res => res.json())
  .then(console.log)
