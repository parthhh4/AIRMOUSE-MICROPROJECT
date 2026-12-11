"""Start AirControl:  python run.py   then open http://127.0.0.1:5000"""
from backend.app import create_app

if __name__ == "__main__":
    print("AirControl running at http://127.0.0.1:5000  (Ctrl+C to stop)")
    create_app().run(host="127.0.0.1", port=5000, threaded=True)
