package com.corperfusion.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // COR's own native plugin (printing); must be registered before super.onCreate
        registerPlugin(CorPrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
